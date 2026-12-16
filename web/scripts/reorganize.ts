/**
 * One-off clean-up of categories (Dec 2026), agreed with Nikita after `npm run catalog-report`.
 * Dry run by default; `--apply` writes. Every step is printed with what it touches.
 *
 *   npm run reorganize                 # shows the plan
 *   npm run reorganize -- --apply      # does it (then: npm run recompute)
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";

process.env.TZ = "Asia/Jerusalem";
const APPLY = process.argv.includes("--apply");
const HID = "5S9LSdvltKu5qfWLoMaN";
const MONTH = "2026-12";
const FIRST_AUTO_MONTH = "2027-01"; // December's payments are already logged

initializeApp({ credential: applicationDefault(), projectId: "simplebudget-family" });
const db = getFirestore();
const h = db.doc(`households/${HID}`);
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, "");
const sh = (a: number) => `${Math.round(a / 100).toLocaleString("ru-RU")} ₪`;

// ---- the plan ----
const MERGES: [from: string, to: string, why: string][] = [
  ["RsJ3dRha9rjHZ9GafCeJ", "jf3zW3wPVWl7rTbijeBh", "Автомобиль / Обслуживание (дубль)"],
  ["GCpyxMbo8kfYLxXtTKKg", "jf3zW3wPVWl7rTbijeBh", "Автомобиль / Обслуживание (скрытый дубль с историей)"],
  ["Fqesr0yOzCsMXfUXE8bd", "ooGafYQ86yWjYMM6ozU6", "Развлечения / Разное (скрытый дубль с историей)"],
  ["xlT4N5Xo1Y0PUkVvaKBR", "er62FBNJQT31sByA0vQD", "Развлечения / Путешествие (дубль)"],
  ["he_bike", "MFcS59ZO8lkXD0kniEzv", "Спорт / Велосипед → Развлечения / Триатлон"],
  ["he_other", "1Ys7jTzo9TAm7vM0Lwu2", "Иное / Иное → Покупки / Разное"],
  ["he_biz", "1Ys7jTzo9TAm7vM0Lwu2", "Иное / Бизнес → Покупки / Разное"],
];
const MOVES: [env: string, group: string, why: string][] = [
  ["jlMT6Mm9OXFjI2q0w0J8", "kFjmlPgV7pQ6RnTYHu8f", "Комиссия карты → Подписки"],
  ["he_zsu", "HVAcPBbPOKV2RXVvWOUE", "ЗСУ → Подарки и благотворительность"],
];
const DELETE_ENVS = ["he_nutri"]; // Спортпит: no transactions
const DELETE_GROUPS = ["aJRl0nu4SKPjU4GQlIGI", "hg_travel", "hg_charity", "hg_sport", "hg_other"]; // only once empty
const DROP_PLAN = ["cI5AGRC86CetZ5cS66D2", "uBTC7W2n0XL2CaMegEcS"]; // Курсы, Личное / Зубной — December plan only
const GRANNY = { group: "HVAcPBbPOKV2RXVvWOUE", id: "env_babushka", name: "Бабушке", bill: "набабушку" };

type Op = { ref: DocumentReference; data: Record<string, unknown> | null; merge?: boolean };
const ops: Op[] = [];
const say = (s: string) => console.log(s);

const [groups, envs, periods, bills, monthTx] = await Promise.all([
  h.collection("groups").get(), h.collection("envelopes").get(), h.collection("periods").get(), h.collection("bills").get(),
  h.collection("transactions").where("monthId", "==", MONTH).get(),
]);
const env = new Map(envs.docs.map((d) => [d.id, d]));
const group = new Map(groups.docs.map((d) => [d.id, d]));
const label = (id: string) => { const e = env.get(id); return e ? `${group.get(e.get("groupId"))?.get("name") ?? "?"} / ${e.get("name")}` : `(${id} нет)`; };
// Plans as they will be after earlier steps, so two merges into one target add up correctly.
const plans = new Map(periods.docs.map((p) => [p.id, { ...((p.get("plan") ?? {}) as Record<string, { amount?: number }>) }]));
const envGroupAfter = new Map(envs.docs.map((d) => [d.id, d.get("groupId") as string]));
const gone = new Set<string>();

say(`\n1) Объединения (операции и строки плана переходят, исходная подкатегория удаляется)`);
for (const [from, to, why] of MERGES) {
  if (!env.has(from) || !env.has(to)) { say(`   ! пропуск: ${why} — нет ${env.has(from) ? to : from}`); continue; }
  const txs = await h.collection("transactions").where("envelopeId", "==", from).get();
  say(`   · ${why}: ${txs.size} операций, «${label(from)}» → «${label(to)}»`);
  for (const t of txs.docs) ops.push({ ref: t.ref, data: { envelopeId: to, updatedAt: FieldValue.serverTimestamp() }, merge: true });
  for (const p of periods.docs) {
    const plan = plans.get(p.id)!;
    if (!plan[from]) continue;
    const sum = (plan[to]?.amount ?? 0) + (plan[from]!.amount ?? 0);
    plan[to] = { ...plan[to], amount: sum }; delete plan[from];
    ops.push({ ref: p.ref, data: { [`plan.${to}.amount`]: sum, [`plan.${from}`]: FieldValue.delete() } });
  }
  if (env.get(from)!.get("recurring") && !env.get(to)!.get("recurring"))
    ops.push({ ref: env.get(to)!.ref, data: { recurring: env.get(from)!.get("recurring") }, merge: true });
  ops.push({ ref: env.get(from)!.ref, data: null });
  gone.add(from); envGroupAfter.delete(from);
}

say(`\n2) Переносы в другую категорию`);
for (const [id, g, why] of MOVES) {
  if (!env.has(id) || !group.has(g)) { say(`   ! пропуск: ${why}`); continue; }
  say(`   · ${why}`);
  ops.push({ ref: env.get(id)!.ref, data: { groupId: g }, merge: true });
  envGroupAfter.set(id, g);
}

say(`\n3) Удаление пустых подкатегорий`);
for (const id of DELETE_ENVS) {
  const n = (await h.collection("transactions").where("envelopeId", "==", id).limit(1).get()).size;
  if (!env.has(id) || n) { say(`   ! пропуск ${label(id)}: ${n ? "есть операции" : "нет такой"}`); continue; }
  say(`   · ${label(id)}`);
  ops.push({ ref: env.get(id)!.ref, data: null }); gone.add(id); envGroupAfter.delete(id);
}

say(`\n4) План декабря: убрать строки скрытых подкатегорий`);
const dec = periods.docs.find((p) => p.id === MONTH);
for (const id of DROP_PLAN) {
  const a = plans.get(MONTH)?.[id]?.amount;
  if (!dec || !a) { say(`   ! нет строки плана для ${label(id)}`); continue; }
  say(`   · ${label(id)}: −${sh(a)}`);
  ops.push({ ref: dec.ref, data: { [`plan.${id}`]: FieldValue.delete() } });
}

say(`\n5) Старые счета → регулярные платежи подкатегорий (с ${FIRST_AUTO_MONTH}; сумма — как в последнем платеже декабря)`);
const live = envs.docs.filter((d) => !gone.has(d.id) && group.get(d.get("groupId"))?.get("kind") !== "savings");
for (const b of bills.docs.filter((x) => x.get("active") !== false)) {
  const key = norm(b.get("name"));
  if (key === GRANNY.bill) {
    say(`   · «${b.get("name")}» → новая подкатегория «${GRANNY.name}» в «${group.get(GRANNY.group)?.get("name")}», ${sh(b.get("amount"))} ${b.get("dayOfMonth")}-го`);
    if (!env.has(GRANNY.id)) ops.push({ ref: h.collection("envelopes").doc(GRANNY.id), data: {
      groupId: GRANNY.group, name: GRANNY.name, order: 99, archived: false, includeInTotal: false, openingBalance: 0,
      recurring: { day: b.get("dayOfMonth"), amount: b.get("amount"), since: FIRST_AUTO_MONTH },
    }, merge: true }); // set (creates), not update
    ops.push({ ref: b.ref, data: { active: false, envelopeId: GRANNY.id }, merge: true });
    continue;
  }
  const target = (b.get("envelopeId") && env.get(b.get("envelopeId"))) || live.find((e) => norm(e.get("name")) === key);
  if (!target) { say(`   ! «${b.get("name")}»: не нашлась подкатегория — останется в списке старых счетов`); continue; }
  const lastDec = monthTx.docs.map((t) => t.data()).filter((t) => t.type === "expense" && t.envelopeId === target.id)
    .sort((x, y) => y.date.toMillis() - x.date.toMillis())[0];
  const amount = lastDec?.amount ?? b.get("amount");
  const already = target.get("recurring");
  say(`   · ${b.get("name")} → «${label(target.id)}», ${sh(amount)} ${b.get("dayOfMonth")}-го${amount !== b.get("amount") ? ` (в счёте было ${sh(b.get("amount"))})` : ""}${already ? " — уже был платёж, оставляю его" : ""}`);
  if (!already) ops.push({ ref: target.ref, data: { recurring: { day: b.get("dayOfMonth"), amount, since: FIRST_AUTO_MONTH } }, merge: true });
  ops.push({ ref: b.ref, data: { active: false, envelopeId: target.id }, merge: true });
}

say(`\n6) Удаление опустевших категорий`);
for (const g of DELETE_GROUPS) {
  const left = [...envGroupAfter.entries()].filter(([, gid]) => gid === g).map(([id]) => label(id));
  if (!group.has(g)) { say(`   ! нет категории ${g}`); continue; }
  if (left.length) { say(`   ! «${group.get(g)!.get("name")}» не пустая (${left.join(", ")}) — оставляю`); continue; }
  say(`   · «${group.get(g)!.get("name")}»`);
  ops.push({ ref: group.get(g)!.ref, data: null });
}

say(`\nВсего записей: ${ops.length}`);
if (!APPLY) { say("Пробный прогон — ничего не записано. Для записи: npm run reorganize -- --apply"); process.exit(0); }
// Deletes last, so moved transactions never point at a missing subcategory mid-way.
const ordered = [...ops.filter((o) => o.data), ...ops.filter((o) => !o.data)];
for (let i = 0; i < ordered.length; i += 400) {
  const b = db.batch();
  for (const o of ordered.slice(i, i + 400)) {
    if (!o.data) b.delete(o.ref);
    else if (o.merge) b.set(o.ref, o.data, { merge: true });
    else b.update(o.ref, o.data);
  }
  await b.commit();
}
say("Готово. Теперь: npm run recompute");

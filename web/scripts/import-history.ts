/**
 * Import the family's old budgets (Numbers 2015–2025, Google Sheets 2025–2026) as v2 months.
 *
 *   npm run import-history                 # dry run: shows how categories resolve and what will be written
 *   npm run import-history -- --apply      # write
 *   npm run import-history -- --remove     # delete everything this import created
 *
 * Input: scripts/history/history.json (not in git — personal data), built from the old files.
 * Old books only kept month totals per line, so each line becomes one transaction on the 1st
 * of its month, tagged #импорт, with the original line name as the note.
 *
 * - Months that already exist in v2 (made in the app or migrated from Flutter) are skipped.
 * - Old categories are matched to today's by name (with aliases); missing ones are created
 *   hidden (archived), so they count in history but don't clutter today's lists.
 * - Savings ("Отложить") are not imported: only spending and income.
 * - Every document gets a fixed id: re-running overwrites, never duplicates.
 */
import { existsSync, readFileSync } from "node:fs";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { periodSummary, SHARED, type TxDoc } from "../src/v2/schema";

process.env.TZ = "Asia/Jerusalem";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string, d: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1]! : d; };
const HID = opt("--household", "5S9LSdvltKu5qfWLoMaN");
const FILE = opt("--file", new URL("./history/history.json", import.meta.url).pathname);
const TAG = "импорт";
const FROM = "history:";

interface Target { key: string; name: string; aliases: string[] }
interface GroupT extends Target { kind: "monthly" | "spend" | "savings"; icon: string; color: string }
interface EnvT extends Target { group: string }
interface Month { source: string; lines: { env: string; item: string; plan: number; actual: number }[]; income: { src: string; item: string; amount: number }[] }
interface History { groups: GroupT[]; envelopes: EnvT[]; sources: Target[]; months: Record<string, Month> }

initializeApp({ credential: applicationDefault(), projectId: "simplebudget-family" });
const db = getFirestore();
const h = db.doc(`households/${HID}`);
const shekels = (a: number) => Math.round(a / 100).toLocaleString("ru-RU");
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
const names = (t: Target) => [t.name, ...t.aliases].map(norm);

async function writeAll(ops: [DocumentReference, object | null][]) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = db.batch();
    for (const [ref, data] of ops.slice(i, i + 400)) data ? b.set(ref, data) : b.delete(ref);
    await b.commit();
    process.stdout.write(`\r  ${Math.min(i + 400, ops.length)}/${ops.length}`);
  }
  if (ops.length) process.stdout.write("\n");
}

async function remove() {
  const txs = await h.collection("transactions").where("migratedFrom", ">=", FROM).where("migratedFrom", "<", "history;").get();
  const periods = (await h.collection("periods").get()).docs.filter((d) => d.get("imported"));
  const made = await Promise.all(["groups", "envelopes", "incomeSources"].map((c) => h.collection(c).where("imported", "==", true).get()));
  const ops: [DocumentReference, null][] = [...txs.docs, ...periods, ...made.flatMap((s) => s.docs)].map((d) => [d.ref, null]);
  console.log(`Removing ${txs.size} transactions, ${periods.length} months, ${made.reduce((a, s) => a + s.size, 0)} created categories/sources.`);
  if (!flag("--apply")) { console.log("Dry run. Add --apply to delete."); return; }
  await writeAll(ops);
  console.log("done");
}

async function main() {
  if (flag("--remove")) return remove();
  if (!existsSync(FILE)) throw new Error(`No ${FILE}. Put history.json there first.`);
  const hist = JSON.parse(readFileSync(FILE, "utf8")) as History;

  const [groupsSnap, envSnap, srcSnap, periodSnap] = await Promise.all(
    ["groups", "envelopes", "incomeSources", "periods"].map((c) => h.collection(c).get()),
  );
  const liveGroups = groupsSnap!.docs.map((d) => ({ id: d.id, name: norm(d.get("name") ?? ""), kind: d.get("kind") as string }));
  const liveEnvs = envSnap!.docs.map((d) => ({ id: d.id, name: norm(d.get("name") ?? ""), groupId: d.get("groupId") as string }));
  const liveSources = srcSnap!.docs.map((d) => ({ id: d.id, name: norm(d.get("name") ?? "") }));
  const kindOfGroup = new Map(liveGroups.map((g) => [g.id, g.kind]));
  const liveGroupName = new Map(groupsSnap!.docs.map((d) => [d.id, d.get("name") as string]));
  const now = new Date();
  const ops: [DocumentReference, object | null][] = [];
  const report: string[] = [];

  // ---- groups ----
  const groupId = new Map<string, string>();
  let order = 100;
  for (const g of hist.groups) {
    const hit = liveGroups.find((x) => names(g).includes(x.name) && (x.kind === "savings") === (g.kind === "savings"));
    if (hit) { groupId.set(g.key, hit.id); continue; }
    const id = `hg_${g.key}`;
    groupId.set(g.key, id);
    if (!liveGroups.some((x) => x.id === id))
      ops.push([h.collection("groups").doc(id), { name: g.name, kind: g.kind, icon: g.icon, color: g.color, order: order++, archived: true, imported: true }]);
  }
  // ---- envelopes ----
  const envId = new Map<string, string>();
  const envKind = new Map<string, string>();
  const used = new Set<string>();
  for (const e of hist.envelopes) {
    const g = hist.groups.find((x) => x.key === e.group)!;
    const savings = g.kind === "savings";
    // Prefer a match inside the category it maps to (two "Страховка" can live in Авто and Страховка);
    // look elsewhere only when that category is new.
    const gid = groupId.get(e.group)!;
    // An alias "name@category" matches only inside that category of yours.
    const fits = (x: { name: string; groupId: string }) => names(e).some((n) => {
      const [nm, grp] = n.split("@");
      return nm === x.name && (!grp || norm(liveGroupName.get(x.groupId) ?? "") === grp);
    });
    const free = (x: { id: string; name: string; groupId: string }) => fits(x) && !used.has(x.id);
    // Then anywhere (same savings/spending kind): «Аренда» may live outside «Дом» today.
    const hit = liveEnvs.find((x) => x.groupId === gid && free(x))
      ?? liveEnvs.find((x) => free(x) && (kindOfGroup.get(x.groupId) === "savings") === savings);
    if (hit) used.add(hit.id);
    envKind.set(e.key, savings ? "savings" : "spend");
    if (hit) { envId.set(e.key, hit.id); report.push(`  = ${g.name} / ${e.name}  →  existing «${envSnap!.docs.find((d) => d.id === hit.id)!.get("name")}»`); continue; }
    const id = `he_${e.key}`;
    envId.set(e.key, id);
    report.push(`  + ${g.name} / ${e.name}  →  new, hidden`);
    if (!liveEnvs.some((x) => x.id === id))
      ops.push([h.collection("envelopes").doc(id), { groupId: groupId.get(e.group), name: e.name, order: order++, archived: true, includeInTotal: savings, openingBalance: 0, imported: true }]);
  }
  // ---- income sources ----
  const srcId = new Map<string, string>();
  for (const s of hist.sources) {
    const hit = liveSources.find((x) => names(s).includes(x.name));
    if (hit) { srcId.set(s.key, hit.id); report.push(`  = доход ${s.name}  →  existing`); continue; }
    const id = `hs_${s.key}`;
    srcId.set(s.key, id);
    report.push(`  + доход ${s.name}  →  new, hidden`);
    if (!liveSources.some((x) => x.id === id)) ops.push([h.collection("incomeSources").doc(id), { name: s.name, order: order++, archived: true, imported: true }]);
  }

  // ---- months ----
  const ownMonths = new Set(periodSnap!.docs.filter((d) => !d.get("imported")).map((d) => d.id));
  const live = new Set(envSnap!.docs.filter((d) => d.get("archived") !== true).map((d) => d.id));
  const byYear = new Map<string, { spent: number; saved: number; income: number; months: number }>();
  const skipped: string[] = [];
  let txCount = 0;
  for (const [m, month] of Object.entries(hist.months)) {
    if (ownMonths.has(m)) { skipped.push(m); continue; }
    const [y, mo] = m.split("-").map(Number) as [number, number];
    const date = new Date(y, mo - 1, 1, 12);
    const plan: Record<string, { amount: number }> = {};
    const txs: TxDoc[] = [];
    const base = { date, monthId: m, memberId: SHARED, tags: [TAG], createdAt: now, updatedAt: now, migratedFrom: `${FROM}${month.source}` };
    month.lines.forEach((l, i) => {
      const id = envId.get(l.env)!;
      if (l.plan > 0) plan[id] = { amount: (plan[id]?.amount ?? 0) + l.plan };
      if (l.actual <= 0) return;
      const type = envKind.get(l.env) === "savings" ? "deposit" : "expense";
      const tx: TxDoc = { ...base, type, amount: l.actual, envelopeId: id, note: `${l.item} #${TAG}` };
      txs.push(tx);
      ops.push([h.collection("transactions").doc(`h_${m}_${i}`), tx]);
    });
    month.income.forEach((x, j) => {
      const tx: TxDoc = { ...base, type: "income", amount: x.amount, sourceId: srcId.get(x.src)!, note: `${x.item} #${TAG}` };
      txs.push(tx);
      ops.push([h.collection("transactions").doc(`h_${m}_i${j}`), tx]);
    });
    txCount += txs.length;
    const summary = periodSummary(txs, live, plan);
    ops.push([h.collection("periods").doc(m), {
      status: "closed", leftoverFromPrior: 0, plan, summary, imported: month.source, incomeTracked: month.income.length > 0,
    }]);
    const yr = byYear.get(m.slice(0, 4)) ?? { spent: 0, saved: 0, income: 0, months: 0 };
    yr.spent += summary.spent; yr.saved += summary.saved; yr.income += summary.income; yr.months++;
    byYear.set(m.slice(0, 4), yr);
  }
  console.log(`Household ${HID}\n\nCategories:\n${report.join("\n")}`);
  // Today's subcategories the import doesn't use — to fix the mapping by hand if needed.
  const groupName = new Map(groupsSnap!.docs.map((d) => [d.id, d.get("name") as string]));
  const unused = envSnap!.docs.filter((d) => !used.has(d.id) && kindOfGroup.get(d.get("groupId")) !== "savings");
  console.log(`\nYour subcategories not matched by the import (${unused.length}):`);
  for (const d of unused) console.log(`  · ${groupName.get(d.get("groupId")) ?? "?"} / ${d.get("name")}${d.get("archived") ? " (hidden)" : ""}`);
  console.log(`\nMonths to import: ${[...byYear.values()].reduce((a, y) => a + y.months, 0)}, transactions: ${txCount}`);
  if (skipped.length) console.log(`Skipped (already in the app): ${skipped.join(", ")}`);
  console.log("\nYear      months    spent ₪     saved ₪    income ₪");
  for (const [yr, v] of byYear) console.log(`${yr}      ${String(v.months).padStart(4)} ${shekels(v.spent).padStart(11)} ${shekels(v.saved).padStart(11)} ${shekels(v.income).padStart(11)}`);
  console.log(`\nDocuments to write: ${ops.length}`);
  if (!flag("--apply")) { console.log("Dry run: nothing written. Add --apply to write."); return; }
  await writeAll(ops);
  await h.set({ historyImportedAt: FieldValue.serverTimestamp() }, { merge: true });
  console.log("done");
}

main().catch((e) => { console.error(e); process.exit(1); });

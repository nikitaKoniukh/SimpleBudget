/**
 * Read-only overview of categories → subcategories with this month's spending and plan, the last
 * 12 months, all-time use, monthly payments and likely duplicates. Writes nothing.
 *
 *   npm run catalog-report                      # current month
 *   npm run catalog-report -- --month 2026-11
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

process.env.TZ = "Asia/Jerusalem";
const args = process.argv.slice(2);
const opt = (f: string, d: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1]! : d; };
const HID = opt("--household", "5S9LSdvltKu5qfWLoMaN");
const now = new Date();
const MONTH = opt("--month", `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
const from12 = (() => { const d = new Date(now.getFullYear(), now.getMonth() - 11, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();

initializeApp({ credential: applicationDefault(), projectId: "simplebudget-family" });
const db = getFirestore();
const h = db.doc(`households/${HID}`);
const sh = (a: number) => Math.round(a / 100).toLocaleString("ru-RU");
const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, "");

const [groups, envs, txs, period, bills] = await Promise.all([
  h.collection("groups").get(), h.collection("envelopes").get(), h.collection("transactions").get(),
  h.collection("periods").doc(MONTH).get(), h.collection("bills").get(),
]);
const plan = (period.get("plan") ?? {}) as Record<string, { amount?: number }>;
type Stat = { month: number; monthN: number; y12: number; all: number; allN: number; last?: string; imported: number };
const stat = new Map<string, Stat>();
for (const d of txs.docs) {
  const t = d.data();
  if (!t.envelopeId || !["expense", "deposit", "withdrawal"].includes(t.type)) continue;
  const s = stat.get(t.envelopeId) ?? { month: 0, monthN: 0, y12: 0, all: 0, allN: 0, imported: 0 };
  const amt = t.type === "withdrawal" ? -t.amount : t.amount;
  if (t.monthId === MONTH) { s.month += amt; s.monthN++; }
  if (t.monthId >= from12) s.y12 += amt;
  s.all += amt; s.allN++;
  if (String(t.migratedFrom ?? "").startsWith("history:")) s.imported++;
  if (!s.last || t.monthId > s.last) s.last = t.monthId;
  stat.set(t.envelopeId, s);
}

console.log(`Household ${HID} · month ${MONTH} · 12 months from ${from12}\n`);
console.log("flags: H = hidden, ↻ = monthly payment, I = only imported history\n");
const orderedGroups = groups.docs.sort((a, b) => (a.get("order") ?? 0) - (b.get("order") ?? 0));
let monthTotal = 0;
for (const g of orderedGroups) {
  const list = envs.docs.filter((e) => e.get("groupId") === g.id).sort((a, b) => (a.get("order") ?? 0) - (b.get("order") ?? 0));
  const gMonth = list.reduce((a, e) => a + (stat.get(e.id)?.month ?? 0), 0);
  const gPlan = list.reduce((a, e) => a + (plan[e.id]?.amount ?? 0), 0);
  if (g.get("kind") !== "savings") monthTotal += gMonth;
  console.log(`■ ${g.get("name")}  [${g.get("kind")}${g.get("archived") ? ", H" : ""}${g.get("imported") ? ", from import" : ""}]  id=${g.id}  · month ${sh(gMonth)} / plan ${sh(gPlan)}`);
  for (const e of list) {
    const s = stat.get(e.id);
    const r = e.get("recurring");
    const flags = [e.get("archived") ? "H" : "", r ? `↻${r.day}:${sh(r.amount)}` : "", s && s.imported === s.allN ? "I" : ""].filter(Boolean).join(" ");
    console.log(`   · ${e.get("name")}${flags ? `  (${flags})` : ""}  id=${e.id}`
      + `  | month ${sh(s?.month ?? 0)} (${s?.monthN ?? 0}) plan ${sh(plan[e.id]?.amount ?? 0)}`
      + ` | 12m ${sh(s?.y12 ?? 0)} | all ${s?.allN ?? 0} tx, last ${s?.last ?? "—"}`);
  }
  if (!list.length) console.log("   (empty)");
}
console.log(`\nSpent this month (without savings): ${sh(monthTotal)} ₪`);

const byName = new Map<string, string[]>();
for (const e of envs.docs) {
  const k = norm(e.get("name") ?? "");
  byName.set(k, [...(byName.get(k) ?? []), `${groups.docs.find((g) => g.id === e.get("groupId"))?.get("name") ?? "?"} / ${e.get("name")}`]);
}
const dups = [...byName.values()].filter((v) => v.length > 1);
if (dups.length) { console.log("\nSame name in several places:"); for (const d of dups) console.log(`  ${d.join("  |  ")}`); }
const oldBills = bills.docs.filter((b) => b.get("active") !== false);
if (oldBills.length) { console.log("\nOld bills still active:"); for (const b of oldBills) console.log(`  ${b.get("name")} ${sh(b.get("amount"))} on ${b.get("dayOfMonth")}`); }

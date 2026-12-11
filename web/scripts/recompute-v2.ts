/**
 * Recompute every month summary (periods/{month}.summary) from the transactions, with the
 * same formula as the Cloud Functions. Needed after the totals rule changes, because the
 * functions only recompute a month when something in it is written.
 *
 *   npm run recompute                      # all households that have v2 months
 *   npm run recompute -- --household <ID>  # one household
 *
 * Uses your gcloud application-default credentials. Only writes `summary` fields.
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { periodSummary, type PlanLine, type TxDoc } from "../src/v2/schema";

const args = process.argv.slice(2);
const i = args.indexOf("--household");
const only = i >= 0 ? args[i + 1] : undefined;

initializeApp({ credential: applicationDefault(), projectId: "simplebudget-family" });
const db = getFirestore();

async function recompute(hid: string) {
  const h = db.doc(`households/${hid}`);
  const [periods, envelopes, txs] = await Promise.all([
    h.collection("periods").get(), h.collection("envelopes").get(), h.collection("transactions").get(),
  ]);
  if (periods.empty) return;
  const live = new Set(envelopes.docs.filter((d) => d.get("archived") !== true).map((d) => d.id));
  const byMonth = new Map<string, TxDoc[]>();
  for (const d of txs.docs) {
    const t = d.data() as TxDoc;
    if (!byMonth.has(t.monthId)) byMonth.set(t.monthId, []);
    byMonth.get(t.monthId)!.push(t);
  }
  const batch = db.batch();
  for (const p of periods.docs) {
    const s = periodSummary(byMonth.get(p.id) ?? [], live, (p.get("plan") ?? {}) as Record<string, PlanLine>);
    const before = p.get("summary")?.remaining;
    batch.update(p.ref, { summary: s });
    console.log(`${hid} ${p.id}: remaining ${(before ?? 0) / 100} → ${s.remaining / 100} ₪`);
  }
  await batch.commit();
}

const ids = only ? [only] : (await db.collection("households").get()).docs.map((d) => d.id);
for (const hid of ids) await recompute(hid);
console.log("done");

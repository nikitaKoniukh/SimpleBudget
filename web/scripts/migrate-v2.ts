/**
 * Copy one household's v1 (Flutter) data into the v2 collections.
 *
 *   gcloud auth application-default login
 *   cd web
 *   npm run migrate -- --household <HOUSEHOLD_ID>            # dry run: report only
 *   npm run migrate -- --household <HOUSEHOLD_ID> --apply    # write v2 docs
 *
 * Re-running keeps everything already in v2 (changes made in the web app) and only
 * adds what is new in v1, plus refreshes the pot history built from v1 counters.
 * --overwrite rewrites every migrated document from v1 instead.
 *
 * Without --household it lists the households it can see. v1 is only read, never
 * modified. Re-running is safe: every v2 document has a fixed id and is overwritten.
 * Writes refuse to run if any reconciliation line differs by more than 1 agora.
 */
import { writeFileSync } from "node:fs";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { migrate, selectWrites, type RawDoc, type V1Dump, type V1Month } from "../src/v2/migrate";

process.env.TZ = "Asia/Jerusalem"; // v1 stored local times without a zone

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };

initializeApp({ credential: applicationDefault(), projectId: "simplebudget-family" });
const db = getFirestore();

const read = async (ref: DocumentReference, col: string): Promise<RawDoc[]> =>
  (await ref.collection(col).get()).docs.map((d) => ({ id: d.id, data: d.data() }));

async function dumpHousehold(hid: string): Promise<V1Dump> {
  const h = db.doc(`households/${hid}`);
  const monthsSnap = await h.collection("months").get();
  const months: V1Month[] = [];
  for (const m of monthsSnap.docs) {
    const [plans, expenses, deposits, incomeEntries, incomeSources, potBalances, loanPayments] = await Promise.all(
      ["plans", "expenses", "deposits", "incomeEntries", "incomeSources", "potBalances", "loanPayments"].map((c) => read(m.ref, c)),
    );
    months.push({ id: m.id, data: m.data(), plans: plans!, expenses: expenses!, deposits: deposits!, incomeEntries: incomeEntries!, incomeSources: incomeSources!, potBalances: potBalances!, loanPayments: loanPayments! });
  }
  const [categories, subcategories, recurringBills, loans] = await Promise.all(
    ["categories", "subcategories", "recurringBills", "loans"].map((c) => read(h, c)),
  );
  return { householdId: hid, categories: categories!, subcategories: subcategories!, recurringBills: recurringBills!, loans: loans!, months };
}

const shekels = (a: number) => (a / 100).toFixed(2);

async function main() {
  const hid = opt("--household");
  if (!hid) {
    const all = await db.collection("households").get();
    console.log("Households:");
    for (const d of all.docs) console.log(`  ${d.id}  ${d.get("name")}  members: ${(d.get("memberIds") ?? []).length}`);
    console.log("\nRun again with --household <id>");
    return;
  }

  console.log(`Reading v1 data of households/${hid} …`);
  const dump = await dumpHousehold(hid);
  const result = migrate(dump);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(`migrate-${hid}-${stamp}.json`, JSON.stringify({ dump, recon: result.recon, warnings: result.warnings }, null, 2));

  console.log("\nDocuments to write:", result.counts);
  if (result.warnings.length) {
    console.log(`\nWarnings (${result.warnings.length}):`);
    for (const w of result.warnings) console.log("  ! " + w);
  }
  console.log("\nReconciliation (v1 → v2, ₪):");
  for (const l of result.recon) {
    const f = l.field === "paidInstallments" ? (x: number) => String(x) : shekels;
    console.log(`  ${l.ok ? "ok  " : "DIFF"} ${l.scope.padEnd(22)} ${l.field.padEnd(17)} ${f(l.v1).padStart(12)} → ${f(l.v2).padStart(12)}`);
  }
  const bad = result.recon.filter((l) => !l.ok);
  console.log(bad.length ? `\n${bad.length} line(s) differ.` : "\nAll lines match.");

  if (!flag("--apply")) {
    console.log("Dry run: nothing written. Add --apply to write the v2 documents.");
    return;
  }
  if (bad.length && !flag("--force")) {
    console.error("Refusing to write while lines differ. Send me the report file; --force overrides.");
    process.exitCode = 1;
    return;
  }

  const existing = new Set<string>();
  for (const col of ["groups", "envelopes", "periods", "transactions", "incomeSources", "bills", "debts"]) {
    for (const d of (await db.collection(`households/${hid}/${col}`).select().get()).docs) existing.add(d.ref.path);
  }
  existing.add(`households/${hid}`);
  const toWrite = selectWrites(result.docs, existing, flag("--overwrite"));
  console.log(`\nAlready in v2: ${existing.size - 1} docs. Writing ${toWrite.length} (new from v1 + pot history)${flag("--overwrite") ? " — overwrite mode" : ""}.`);

  let batch = db.batch(), inBatch = 0, written = 0;
  for (const d of toWrite) {
    batch.set(db.doc(d.path), d.data, { merge: d.path === `households/${hid}` });
    if (++inBatch === 400) {
      await batch.commit();
      written += inBatch; inBatch = 0; batch = db.batch();
      process.stdout.write(`\r  written ${written}/${toWrite.length}`);
    }
  }
  if (inBatch) { await batch.commit(); written += inBatch; }
  console.log(`\r  written ${written}/${toWrite.length}.`);

  // A re-run (e.g. on cutover day) must also drop migrated docs whose v1 source was
  // deleted since. Documents created in the web app have no migratedFrom: kept.
  const keep = new Set(result.docs.map((d) => d.path));
  const stale = (await db.collection(`households/${hid}/transactions`).where("migratedFrom", ">", "").get())
    .docs.filter((d) => !keep.has(d.ref.path));
  for (let i = 0; i < stale.length; i += 400) {
    const b = db.batch();
    for (const d of stale.slice(i, i + 400)) b.delete(d.ref);
    await b.commit();
  }
  console.log(`  removed ${stale.length} stale migrated transaction(s). Done.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

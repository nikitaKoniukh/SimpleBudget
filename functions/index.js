const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

// Everything runs next to the Firestore database (europe-west1).
setGlobalOptions({ region: "europe-west1" });
initializeApp();

// Membership is checked in the rules against households/{id}.memberIds, so there are no
// custom claims to keep in sync (the old syncMembershipClaims/refreshMembershipClaims are gone).

// ---------- v2 aggregates (web app) ----------
// Recomputed from transactions on every write, never incremented, so retries and
// out-of-order events can't drift. Firestore triggers must run in the database's region.

const { periodSummary, potBalanceOf } = require("./v2");
const V2_REGION = "europe-west1";

async function recomputePeriod(db, hid, monthId) {
  const h = db.doc(`households/${hid}`);
  const [txSnap, envSnap, periodSnap] = await Promise.all([
    h.collection("transactions").where("monthId", "==", monthId).get(),
    h.collection("envelopes").get(),
    h.collection("periods").doc(monthId).get(),
  ]);
  const live = new Set(envSnap.docs.filter((d) => d.get("archived") !== true).map((d) => d.id));
  const summary = periodSummary(txSnap.docs.map((d) => d.data()), live, periodSnap.get("plan"));
  summary.updatedAt = new Date();
  await h.collection("periods").doc(monthId).set({ summary }, { merge: true });
}

async function recomputePot(db, hid, envelopeId) {
  const h = db.doc(`households/${hid}`);
  const envRef = h.collection("envelopes").doc(envelopeId);
  const [envSnap, txSnap] = await Promise.all([
    envRef.get(),
    h.collection("transactions").where("envelopeId", "==", envelopeId).get(),
  ]);
  if (!envSnap.exists) return;
  const balance = potBalanceOf(txSnap.docs.map((d) => d.data()), envSnap.get("openingBalance"));
  await envRef.update({ balance });
}

async function recomputeDebt(db, hid, debtId) {
  const h = db.doc(`households/${hid}`);
  const debtRef = h.collection("debts").doc(debtId);
  const [debtSnap, txSnap] = await Promise.all([
    debtRef.get(),
    h.collection("transactions").where("debtId", "==", debtId).get(),
  ]);
  if (!debtSnap.exists) return;
  const d = debtSnap.data();
  const reducing = txSnap.docs.map((x) => x.data()).filter((t) => t.reducesBalance !== false);
  const remaining = Math.max(0, (Number(d.openingRemaining) || 0) - reducing.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const paidInstallments = d.kind === "installment" ? (Number(d.openingPaidInstallments) || 0) + reducing.length : 0;
  const update = { remaining, paidInstallments };
  if (remaining === 0 && d.status === "active") update.status = "paidOff";
  await debtRef.update(update);
}

exports.v2TransactionAggregates = onDocumentWritten(
  { document: "households/{hid}/transactions/{txId}", region: V2_REGION },
  async (event) => {
    const db = getFirestore();
    const { hid } = event.params;
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    const pick = (k) => [...new Set([before?.[k], after?.[k]].filter(Boolean))];
    const potTypes = new Set(["deposit", "withdrawal", "adjustment"]);
    const pots = [before, after]
      .filter((t) => t && potTypes.has(t.type) && t.envelopeId)
      .map((t) => t.envelopeId);
    await Promise.all([
      ...pick("monthId").map((m) => recomputePeriod(db, hid, m)),
      ...[...new Set(pots)].map((e) => recomputePot(db, hid, e)),
      ...pick("debtId").map((d) => recomputeDebt(db, hid, d)),
    ]);
  },
);

// Plan edits and archiving change "planned" and which envelopes count.
exports.v2PeriodPlanChanged = onDocumentWritten(
  { document: "households/{hid}/periods/{monthId}", region: V2_REGION },
  async (event) => {
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    if (!after) return;
    // Our own summary write re-triggers this function: only react to plan changes.
    if (JSON.stringify(before?.plan ?? null) === JSON.stringify(after.plan ?? null)) return;
    await recomputePeriod(getFirestore(), event.params.hid, event.params.monthId);
  },
);


// Editing a debt's opening values (the web app's debt form) changes remaining/paid.
exports.v2DebtChanged = onDocumentWritten(
  { document: "households/{hid}/debts/{debtId}", region: V2_REGION },
  async (event) => {
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    if (!after) return;
    const keys = ["openingRemaining", "openingPaidInstallments", "kind"];
    if (before && keys.every((k) => before[k] === after[k])) return; // our own aggregate write
    await recomputeDebt(getFirestore(), event.params.hid, event.params.debtId);
  },
);

// Join a household with its invite code. Runs on the server so clients never need to
// list or read households they don't belong to.
exports.joinHousehold = onCall({ region: V2_REGION }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in required.");
  const uid = request.auth.uid;
  const code = String(request.data?.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new HttpsError("invalid-argument", "Bad code.");
  const db = getFirestore();
  const found = await db.collection("households").where("inviteCode", "==", code).limit(1).get();
  const h = found.docs[0];
  if (!h) throw new HttpsError("not-found", "No household with this code.");
  const token = request.auth.token || {};
  const name = String(token.name || token.email || "").split(" ")[0].split("@")[0];
  const { FieldValue } = require("firebase-admin/firestore");
  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(h.ref);
    if (!(fresh.get("memberIds") || []).includes(uid)) {
      tx.update(h.ref, { memberIds: FieldValue.arrayUnion(uid), [`memberProfiles.${uid}`]: { name, role: "editor" } });
    }
    tx.set(db.doc(`users/${uid}`), {
      email: token.email || "", householdIds: FieldValue.arrayUnion(h.id), activeHouseholdId: h.id,
    }, { merge: true });
  });
  return { householdId: h.id };
});

// ---------- recurring payments ----------
// Every morning (Israel time) post the expenses of subcategories marked "recurring" whose day
// has come this month. Idempotent: the month is recorded on the subcategory (recurring.lastPosted),
// so a deleted auto-entry is not re-created, and a payment already logged by hand is respected.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { israelToday, decide, dueDate } = require("./recurring");

async function postRecurring(db, now = new Date()) {
  const today = israelToday(now);
  const envs = await db.collectionGroup("envelopes").where("recurring.day", ">=", 1).get();
  let posted = 0;
  for (const env of envs.docs) {
    if (env.get("archived") === true) continue;
    const hid = env.ref.parent.parent.id;
    const rec = env.get("recurring");
    const monthTx = (await db.collection(`households/${hid}/transactions`)
      .where("monthId", "==", today.monthId).where("envelopeId", "==", env.id).get()).docs.map((d) => d.data());
    const r = decide(rec, today, monthTx, env.id);
    if (r.action === "skip") continue;
    const batch = db.batch();
    if (r.action === "post") {
      const ts = new Date();
      batch.set(db.collection(`households/${hid}/transactions`).doc(`auto_${env.id}_${today.monthId}`), {
        type: "expense", amount: rec.amount, date: dueDate(today, r.due), monthId: today.monthId, envelopeId: env.id,
        memberId: rec.memberId || "shared", note: `${env.get("name")} #авто`, tags: ["авто"], createdBy: "auto",
        createdAt: ts, updatedAt: ts,
      });
      posted++;
    }
    batch.update(env.ref, { "recurring.lastPosted": today.monthId });
    await batch.commit();
  }
  return posted;
}

exports.postRecurringPayments = onSchedule(
  { schedule: "15 6 * * *", timeZone: "Asia/Jerusalem", region: V2_REGION, retryCount: 2 },
  async () => { await postRecurring(getFirestore()); },
);

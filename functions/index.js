const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

setGlobalOptions({ region: "us-central1" });
initializeApp();

async function setHouseholdClaims(uid, householdIds) {
  const ids = Array.isArray(householdIds) ? householdIds : [];
  await getAuth().setCustomUserClaims(uid, { householdIds: ids });
}

exports.syncMembershipClaims = onDocumentWritten(
  "users/{uid}",
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    await setHouseholdClaims(event.params.uid, after.data()?.householdIds);
  },
);

exports.refreshMembershipClaims = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  const uid = request.auth.uid;
  const snap = await getFirestore().doc(`users/${uid}`).get();
  const ids = snap.data()?.householdIds ?? [];
  await setHouseholdClaims(uid, ids);
  return { householdIds: ids };
});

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

// node --test functions/v2.test.js
const test = require("node:test");
const assert = require("node:assert");
const { periodSummary, potBalanceOf } = require("./v2");

test("periodSummary matches the app formula; archived envelopes still count, their plan does not", () => {
  const txs = [
    { type: "income", amount: 1000000 },
    { type: "expense", amount: 31240, envelopeId: "groc", memberId: "u2" },
    { type: "expense", amount: 5000, envelopeId: "old" },
    { type: "deposit", amount: 150000, envelopeId: "trip" },
    { type: "withdrawal", amount: 40000, envelopeId: "trip" },
    { type: "loanPayment", amount: 125000, debtId: "car" },
  ];
  const s = periodSummary(txs, new Set(["groc", "trip"]), { groc: { amount: 400000 }, old: { amount: 9 } });
  assert.deepStrictEqual(
    { income: s.income, spent: s.spent, saved: s.saved, debtPaid: s.debtPaid, planned: s.planned, remaining: s.remaining },
    { income: 1000000, spent: 36240, saved: 150000, debtPaid: 125000, planned: 400000, remaining: 688760 },
  );
  assert.deepStrictEqual(s.byMember, { u2: 31240, shared: 5000 });
});

test("potBalanceOf", () => {
  assert.strictEqual(potBalanceOf([
    { type: "adjustment", amount: 1690000 }, { type: "deposit", amount: 150000 },
    { type: "withdrawal", amount: 40000 }, { type: "expense", amount: 1 },
  ], 0), 1800000);
});

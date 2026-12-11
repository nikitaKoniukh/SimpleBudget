// Pure aggregate formulas for v2. Must match web/src/v2/schema.ts.

function periodSummary(txs, liveEnvelopes, plan) {
  const s = { income: 0, spent: 0, saved: 0, debtPaid: 0, planned: 0, byEnvelope: {}, byMember: {} };
  for (const [envId, line] of Object.entries(plan || {})) {
    if (liveEnvelopes.has(envId)) s.planned += Number(line?.amount) || 0;
  }
  for (const t of txs) {
    const amount = Number(t.amount) || 0;
    const env = t.envelopeId;
    if (t.type === "income") s.income += amount;
    // Every transaction counts (archived subcategories too); live set only limits the plan.
    else if (t.type === "expense") {
      s.spent += amount;
      s.byEnvelope[env] = s.byEnvelope[env] || { spent: 0, saved: 0 };
      s.byEnvelope[env].spent += amount;
      const who = t.memberId || "shared";
      s.byMember[who] = (s.byMember[who] || 0) + amount;
    } else if (t.type === "deposit") {
      s.saved += amount;
      s.byEnvelope[env] = s.byEnvelope[env] || { spent: 0, saved: 0 };
      s.byEnvelope[env].saved += amount;
    } else if (t.type === "loanPayment") s.debtPaid += amount;
  }
  s.remaining = s.income - s.spent - s.saved - s.debtPaid;
  return s;
}

function potBalanceOf(txs, opening) {
  return txs.reduce((b, t) => {
    const a = Number(t.amount) || 0;
    if (t.type === "deposit" || t.type === "adjustment") return b + a;
    if (t.type === "withdrawal") return b - a;
    return b;
  }, Number(opening) || 0);
}

module.exports = { periodSummary, potBalanceOf };

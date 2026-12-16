// Recurring payments set on a subcategory (envelopes/{id}.recurring = { day, amount, since, lastPosted?, memberId? }).
// A daily job posts the expense on its day. Pure helpers here; the job is in index.js.

/** Today's date in Israel, whatever the server's zone. */
function israelToday(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), monthId: `${p.year}-${p.month}` };
}

const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * What to do with one envelope today: "skip" | "paid" (already paid by hand → just mark the month)
 * | "post". Day 31 in a 30-day month means the last day.
 */
function decide(rec, today, monthTx, envelopeId) {
  if (!rec || !(rec.day >= 1) || !(rec.amount > 0)) return { action: "skip", reason: "off" };
  if (rec.since && rec.since > today.monthId) return { action: "skip", reason: "not yet" };
  if (rec.lastPosted && rec.lastPosted >= today.monthId) return { action: "skip", reason: "done" };
  const due = Math.min(rec.day, daysIn(today.y, today.m));
  if (today.d < due) return { action: "skip", reason: "later", due };
  const manual = monthTx.some((t) => t.type === "expense" && t.envelopeId === envelopeId && t.amount >= rec.amount * 0.9);
  return manual ? { action: "paid", due } : { action: "post", due };
}

/** 09:00 Israel time on the due day (UTC+2/+3 → 07:00 UTC is 09:00 or 10:00 local). */
const dueDate = (today, due) => new Date(Date.UTC(today.y, today.m - 1, due, 7, 0));

module.exports = { israelToday, decide, dueDate, daysIn };

const test = require("node:test");
const assert = require("node:assert");
const { israelToday, decide, dueDate } = require("./recurring");

const today = { y: 2026, m: 12, d: 15, monthId: "2026-12" };
const rec = { day: 15, amount: 5500, since: "2026-12" };

test("Israel date across midnight UTC", () => {
  assert.deepStrictEqual(israelToday(new Date("2026-12-15T22:30:00Z")), { y: 2026, m: 12, d: 16, monthId: "2026-12" });
});
test("posts on the day, not before, once per month", () => {
  assert.equal(decide(rec, today, [], "e").action, "post");
  assert.equal(decide(rec, { ...today, d: 14 }, [], "e").action, "skip");
  assert.equal(decide({ ...rec, lastPosted: "2026-12" }, today, [], "e").action, "skip");
  assert.equal(decide({ ...rec, since: "2027-01" }, today, [], "e").action, "skip");
  assert.equal(decide(rec, { ...today, d: 20 }, [], "e").action, "post"); // catches up after a missed day
});
test("already paid by hand → only mark the month", () => {
  assert.equal(decide(rec, today, [{ type: "expense", envelopeId: "e", amount: 5000 }], "e").action, "paid");
  assert.equal(decide(rec, today, [{ type: "expense", envelopeId: "e", amount: 1000 }], "e").action, "post");
});
test("day 31 in February → last day", () => {
  const feb = { y: 2027, m: 2, d: 28, monthId: "2027-02" };
  assert.deepStrictEqual(decide({ day: 31, amount: 100 }, feb, [], "e"), { action: "post", due: 28 });
  assert.equal(dueDate(feb, 28).toISOString(), "2027-02-28T07:00:00.000Z");
});

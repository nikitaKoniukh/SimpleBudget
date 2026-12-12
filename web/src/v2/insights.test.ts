import { describe, expect, it } from "vitest";
import { cagr, categoryTree, compareYears, fullYears, monthGrid, monthSeries, savingsRate, yearAggs, yearValue, LOANS_ID } from "./insights";
import type { Envelope, Group, Period } from "./client";

const sum = (spent: Record<string, number>, income = 0, debtPaid = 0) => {
  const byEnvelope = Object.fromEntries(Object.entries(spent).map(([k, v]) => [k, { spent: v, saved: 0 }]));
  const s = Object.values(spent).reduce((a, b) => a + b, 0);
  return { income, spent: s, saved: 0, debtPaid, planned: 0, remaining: income - s, byEnvelope, byMember: {} };
};
const per = (id: string, spent: Record<string, number>, income = 0, extra: Partial<Period> = {}, debt = 0): Period =>
  ({ id, status: "closed", leftoverFromPrior: 0, plan: {}, summary: sum(spent, income, debt), ...extra });
const groups: Group[] = [
  { id: "food", name: "Еда", color: "#81c784", icon: "food", kind: "spend", order: 0, archived: false },
  { id: "save", name: "Копилки", color: "#ffcc80", icon: "savings", kind: "savings", order: 1, archived: false },
];
const envs: Envelope[] = [
  { id: "groc", groupId: "food", name: "Продукты", order: 0, archived: false, includeInTotal: true },
  { id: "cafe", groupId: "food", name: "Кафе", order: 1, archived: true, includeInTotal: true },
  { id: "trip", groupId: "save", name: "Отпуск", order: 0, archived: false, includeInTotal: true },
];
const periods = [
  per("2023-01", { groc: 100, cafe: 20 }, 0, { incomeTracked: false }),
  per("2023-02", { groc: 140 }, 0, { incomeTracked: false }, 30),
  per("2024-01", { groc: 150, gone: 10 }, 400),
  per("2024-02", { groc: 130 }, 300),
  per("2027-01", { groc: 999 }),          // future: ignored
];

describe("insights", () => {
  const series = monthSeries(periods, "2024-12");
  it("builds the series: no future months, income null where not recorded", () => {
    expect(series.map((m) => m.id)).toEqual(["2023-01", "2023-02", "2024-01", "2024-02"]);
    expect(series[0]!.income).toBeNull();
    expect(series[2]!.income).toBe(400);
  });
  it("tree keeps hidden subcategories, adds unknown ones and loans, skips savings", () => {
    const tree = categoryTree(groups, envs, series, { loans: "L", other: "O" });
    expect(tree.map((n) => n.id)).toEqual(["food", "__other", LOANS_ID]);
    expect(tree[0]!.envIds).toEqual(["groc", "cafe"]);
    const food = tree[0]!;
    expect(yearValue(series, "2023", food, "total")).toBe(260);
    expect(yearValue(series, "2023", food, "avg")).toBe(130);
    expect(yearValue(series, "2023", null, "total")).toBe(290); // with the loan payment
  });
  it("aggregates years and savings rate only over months with income", () => {
    const a = yearAggs(series);
    expect(a.map((x) => [x.year, x.months, x.incomeMonths])).toEqual([["2023", 2, 0], ["2024", 2, 2]]);
    expect(savingsRate(series)).toBeCloseTo((700 - 290) / 700);
    expect(fullYears(a, 2)).toEqual(["2023", "2024"]);
  });
  it("compares years per month and grids months", () => {
    const tree = categoryTree(groups, envs, series, { loans: "L", other: "O" });
    const c = compareYears(series, tree, "2023", "2024");
    expect(c.find((x) => x.node.id === "food")).toMatchObject({ a: 130, b: 140, diff: 10 });
    expect(c[0]!.node.id).toBe(LOANS_ID); // −15 is the biggest move
    expect(monthGrid(series, null, ["2024"])[0]!.slice(0, 3)).toEqual([160, 130, null]);
    expect(cagr(100, 121, 2)).toBeCloseTo(0.1);
  });
});

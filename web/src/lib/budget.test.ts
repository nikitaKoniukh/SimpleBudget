import { describe, expect, it } from "vitest";
import { envelopes, loanProgress, monthTotals, perDay, upcomingBills, type MonthData } from "./budget";
import { daysLeft, monthLabel, shiftMonth } from "./month";
import { argbToHex, money } from "./money";
import type { Category, Subcategory } from "../data/types";

const cat = (id: string, type: Category["type"], sortOrder = 0): Category =>
  ({ id, nameEn: id, nameRu: id, colorValue: 0xff81c784, iconKey: "x", type, sortOrder });
const sub = (id: string, categoryId: string, archived = false): Subcategory =>
  ({ id, categoryId, nameEn: id, nameRu: id, sortOrder: 0, archived, includeInTotal: true });
const e = (subcategoryId: string, amount: number) => ({ id: `${subcategoryId}${amount}`, subcategoryId, amount, date: "2026-12-01" });

const data: MonthData = {
  categories: [cat("food", "spend", 1), cat("home", "monthly", 0), cat("save", "savings")],
  subcategories: [sub("groceries", "food"), sub("cafe", "food"), sub("rent", "home"), sub("pot", "save"), sub("old", "food", true)],
  plans: [
    { subcategoryId: "groceries", planned: 1000 },
    { subcategoryId: "cafe", planned: 200 },
    { subcategoryId: "rent", planned: 5000 },
    { subcategoryId: "old", planned: 999 },
  ],
  expenses: [e("groceries", 700), e("cafe", 500), e("rent", 5000), e("old", 50)],
  deposits: [e("pot", 300)],
  income: [{ id: "i", sourceId: "s", amount: 10000 }],
  loanPayments: [{ id: "l", loanId: "x", amount: 250, date: "2026-12-10" }],
  leftoverFromPrior: 0,
};

describe("monthTotals", () => {
  it("matches the Flutter rules: archived subcategories are ignored", () => {
    expect(monthTotals(data)).toEqual({ income: 10000, planned: 6200, spent: 6200, saved: 300, debtPaid: 250, remaining: 3250 });
  });
});

describe("envelopes", () => {
  it("rolls subcategories up to categories, sorted, savings excluded", () => {
    const r = envelopes(data);
    expect(r.map((x) => x.category.id)).toEqual(["home", "food"]);
    const food = r[1]!;
    expect(food.planned).toBe(1200);
    expect(food.spent).toBe(1200);
    expect(r[0]!.state).toBe("warn");
  });
  it("flags overspend", () => {
    const r = envelopes({ ...data, plans: [{ subcategoryId: "groceries", planned: 100 }] });
    expect(r.find((x) => x.category.id === "food")!.state).toBe("over");
  });
});

describe("helpers", () => {
  it("perDay", () => {
    expect(perDay(6400, 20)).toBe(320);
    expect(perDay(-50, 10)).toBe(0);
    expect(perDay(100, 0)).toBeNull();
  });
  it("daysLeft and shiftMonth", () => {
    const today = new Date(2026, 11, 11);
    expect(daysLeft("2026-12", today)).toBe(21);
    expect(daysLeft("2026-11", today)).toBe(0);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("monthLabel", () => {
    expect(monthLabel("2026-12", "ru")).toBe("Декабрь 2026");
  });
  it("upcomingBills rolls over to next month and clamps short months", () => {
    const bills = [
      { id: "a", name: "A", amount: 1, dayOfMonth: 14 },
      { id: "b", name: "B", amount: 1, dayOfMonth: 1 },
      { id: "c", name: "C", amount: 1, dayOfMonth: 31 },
    ];
    const r = upcomingBills(bills, new Date(2027, 1, 20));
    expect(r.map((x) => [x.bill.id, x.inDays])).toEqual([["c", 8], ["b", 9], ["a", 22]]);
  });
  it("loanProgress", () => {
    expect(loanProgress({ id: "x", name: "", type: "installment", originalAmount: 0, remainingBalance: 0, totalInstallments: 60, paidInstallments: 15, status: "active", sortOrder: 0 })).toBe(0.25);
  });
  it("money and colors", () => {
    expect(money(6420, "ru")).toBe("\u20666\u00a0420 ₪\u2069");
    expect(money(-312.4, "ru")).toBe("\u2066−312,40 ₪\u2069");
    expect(argbToHex(0xff81c784)).toBe("#81c784");
  });
});

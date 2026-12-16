import { describe, expect, it } from "vitest";
import { migrate, selectWrites, type V1Dump, type V1Month } from "./migrate";
import { tagsFromNote } from "./schema";

process.env.TZ = "Asia/Jerusalem";

const month = (id: string, parts: Partial<V1Month> = {}): V1Month => ({
  id, data: { status: "active", leftoverFromPrior: 0 },
  plans: [], expenses: [], deposits: [], incomeEntries: [], incomeSources: [], potBalances: [], loanPayments: [], ...parts,
});

const dump: V1Dump = {
  householdId: "H",
  categories: [
    { id: "food", data: { nameEn: "Food", nameRu: "Еда", colorValue: 0xff81c784, iconKey: "groceries", type: "spend", sortOrder: 1 } },
    { id: "save", data: { nameEn: "Savings", nameRu: "", colorValue: 0xffffb74d, type: "savings", sortOrder: 2 } },
  ],
  subcategories: [
    { id: "groc", data: { categoryId: "food", nameEn: "Groceries", nameRu: "Продукты" } },
    { id: "old", data: { categoryId: "food", nameEn: "Old", nameRu: "Старое", archived: true } },
    { id: "trip", data: { categoryId: "save", nameEn: "Trip", nameRu: "Отпуск", targetAmount: 30000 } },
  ],
  recurringBills: [{ id: "el", data: { name: "Электричество", amount: 480.5, dayOfMonth: 14 } }],
  loans: [{ id: "car", data: { name: "Машина", type: "installment", originalAmount: 75000, remainingBalance: 42300, paidInstallments: 23, totalInstallments: 60, sortOrder: 0 } }],
  months: [
    month("2026-11", {
      plans: [{ id: "groc", data: { planned: 4000 } }],
      incomeSources: [{ id: "s1", data: { nameEn: "Salary", nameRu: "Зарплата" } }],
      incomeEntries: [{ id: "i1", data: { sourceId: "s1", amount: 12800, createdAt: "2026-11-10T09:00:00.000", createdBy: "u1" } }],
      expenses: [
        { id: "x1", data: { subcategoryId: "groc", amount: 312.4, date: "2026-11-11T00:00:00.000", note: "Шуферсаль #шабат", createdBy: "u2" } },
        { id: "x2", data: { subcategoryId: "old", amount: 50, date: "2026-11-12T00:00:00.000" } },
      ],
      deposits: [{ id: "d1", data: { subcategoryId: "trip", amount: 1500, date: "2026-11-15T00:00:00.000", createdBy: "u1" } }],
      potBalances: [{ id: "trip", data: { openingBalance: 16900, deposited: 1500, withdrawn: 0, balance: 18400 } }],
      loanPayments: [{ id: "p1", data: { loanId: "car", amount: 1250, date: "2026-11-10T00:00:00.000" } }],
    }),
    month("2026-12", {
      // New month copied sources with a new id: must merge by name.
      incomeSources: [{ id: "s9", data: { nameEn: "Salary", nameRu: "Зарплата" } }],
      incomeEntries: [{ id: "i2", data: { sourceId: "s9", amount: 12800, createdAt: "2026-12-10T09:00:00.000" } }],
      // Manual opening correction (+100) and a withdrawal of 400.
      potBalances: [{ id: "trip", data: { openingBalance: 18500, deposited: 0, withdrawn: 400, balance: 18100 } }],
      loanPayments: [{ id: "p2", data: { loanId: "car", amount: 1250, date: "2026-12-10T00:00:00.000" } }],
    }),
  ],
};

const byPath = (r: ReturnType<typeof migrate>, p: string) => r.docs.find((d) => d.path === `households/H/${p}`)?.data as Record<string, unknown>;

describe("migrate v1 → v2", () => {
  const r = migrate(dump, new Date("2026-12-11T18:00:00Z"));

  it("reconciles every month, pot and debt", () => {
    expect(r.recon.filter((l) => !l.ok)).toEqual([]);
    expect(r.recon.find((l) => l.scope === "2026-11" && l.field === "spent")).toMatchObject({ v1: 31240, v2: 31240 });
    expect(r.recon.find((l) => l.scope === "pot trip")).toMatchObject({ v1: 1810000, v2: 1810000 });
    expect(r.recon.find((l) => l.scope === "debt car" && l.field === "remaining")).toMatchObject({ v1: 4230000, v2: 4230000 });
    expect(r.recon.find((l) => l.field === "paidInstallments")).toMatchObject({ v1: 23, v2: 23 });
  });

  it("stores money in agorot, names single, colors hex, tags from notes", () => {
    expect(byPath(r, "groups/food")).toMatchObject({ name: "Еда", color: "#81c784", kind: "spend" });
    expect(byPath(r, "groups/save")).toMatchObject({ name: "Savings" });
    expect(byPath(r, "bills/el")).toMatchObject({ amount: 48050 });
    expect(byPath(r, "transactions/e_x1")).toMatchObject({ type: "expense", amount: 31240, memberId: "u2", tags: ["шабат"], monthId: "2026-11" });
    expect(byPath(r, "transactions/e_x2")).toMatchObject({ memberId: "shared" });
    expect(byPath(r, "periods/2026-11")).toMatchObject({ plan: { groc: { amount: 400000 } } });
  });

  it("rebuilds pot history from monthly counters", () => {
    expect(byPath(r, "transactions/a_2026-11_trip")).toMatchObject({ type: "adjustment", amount: 1690000, note: "Начальный остаток" });
    expect(byPath(r, "transactions/a_2026-12_trip")).toMatchObject({ amount: 10000 });
    expect(byPath(r, "transactions/w_2026-12_trip")).toMatchObject({ type: "withdrawal", amount: 40000 });
  });

  it("merges per-month income sources by name", () => {
    expect(r.docs.filter((d) => d.path.includes("/incomeSources/"))).toHaveLength(1);
    expect(byPath(r, "transactions/i_i2")).toMatchObject({ sourceId: "s1" });
  });

  it("sets debt opening values so payments replay to v1 state", () => {
    expect(byPath(r, "debts/car")).toMatchObject({ openingRemaining: 4480000, openingPaidInstallments: 21 });
  });

  it("writes aggregates (archived subcategory spending still counts)", () => {
    expect(byPath(r, "periods/2026-11")).toMatchObject({ summary: { income: 1280000, spent: 36240, saved: 150000, debtPaid: 125000, planned: 400000, byMember: { u2: 31240 } } });
    expect(byPath(r, "envelopes/trip")).toMatchObject({ balance: 1810000 });
    expect(byPath(r, "debts/car")).toMatchObject({ remaining: 4230000, paidInstallments: 23 });
  });

  it("is deterministic (idempotent ids)", () => {
    const again = migrate(dump, new Date("2026-12-11T18:00:00Z"));
    expect(again.docs.map((d) => d.path)).toEqual(r.docs.map((d) => d.path));
  });

  it("tagsFromNote", () => {
    expect(tagsFromNote("#Шабат хлеб #школа #шабат")).toEqual(["шабат", "школа"]);
    expect(tagsFromNote(undefined)).toEqual([]);
  });
});

describe("selectWrites", () => {
  const docs = [
    { path: "households/H", data: {} },
    { path: "households/H/groups/food", data: {} },
    { path: "households/H/groups/new", data: {} },
    { path: "households/H/transactions/e_x1", data: {} },
    { path: "households/H/transactions/e_x9", data: {} },
    { path: "households/H/transactions/w_2026-12_trip", data: {} },
  ];
  const existing = new Set(["households/H", "households/H/groups/food", "households/H/transactions/e_x1", "households/H/transactions/w_2026-12_trip"]);
  it("keeps web edits, adds new v1 docs, refreshes synthesized pot history and the household flag", () => {
    expect(selectWrites(docs, existing, false).map((d) => d.path)).toEqual([
      "households/H", "households/H/groups/new", "households/H/transactions/e_x9", "households/H/transactions/w_2026-12_trip",
    ]);
  });
  it("--overwrite writes everything", () => {
    expect(selectWrites(docs, existing, true)).toHaveLength(6);
  });
});

import { billPaid } from "./view";
describe("billPaid", () => {
  const bill = { id: "b", name: "Электричество", amount: 48000, dayOfMonth: 14, envelopeId: "elec", active: true };
  const tx = (p: Partial<import("./client").Tx>) => ({ id: "t", type: "expense" as const, amount: 0, date: new Date(), monthId: "2026-12", memberId: "u", tags: [], pending: false, ...p });
  it("matches by subcategory and amount, or by name in the note", () => {
    expect(billPaid(bill, [tx({ envelopeId: "elec", amount: 47000 })])).toBe(true);
    expect(billPaid(bill, [tx({ envelopeId: "elec", amount: 10000 })])).toBe(false);
    expect(billPaid(bill, [tx({ note: "оплатил электричество" , amount: 1 })])).toBe(true);
    expect(billPaid(bill, [])).toBe(false);
  });
});

import { recurringItems } from "./view";
describe("recurringItems", () => {
  const g = [{ id: "home", name: "Дом", color: "#000", icon: "home", kind: "monthly" as const, order: 0, archived: false }];
  const env = (id: string, r: object) => ({ id, groupId: "home", name: id, order: 0, archived: false, includeInTotal: true, recurring: r as never });
  it("next date: this month until posted, then next month; respects 'since' and short months", () => {
    const today = new Date(2026, 1, 10); // 10 Feb 2026
    const items = recurringItems([
      env("a", { day: 12, amount: 100 }),
      env("b", { day: 5, amount: 100, lastPosted: "2026-02" }),
      env("c", { day: 31, amount: 100 }),
      env("d", { day: 12, amount: 100, since: "2026-03" }),
    ], g, today);
    expect(items.map((i) => [i.env.id, i.inDays])).toEqual([["a", 2], ["c", 18], ["b", 23], ["d", 30]]);
    expect(items.find((i) => i.env.id === "b")!.postedThisMonth).toBe(true);
  });
});

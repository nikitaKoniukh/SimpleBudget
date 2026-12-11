import type { Category, Entry, IncomeEntry, Loan, LoanPayment, MonthPlan, PotBalance, RecurringBill, Subcategory } from "../data/types";

export interface MonthData {
  categories: Category[];
  subcategories: Subcategory[];
  plans: MonthPlan[];
  expenses: Entry[];
  deposits: Entry[];
  income: IncomeEntry[];
  loanPayments: LoanPayment[];
  leftoverFromPrior: number;
}

export interface Totals {
  income: number;
  planned: number;
  spent: number;
  saved: number;
  debtPaid: number;
  /** Income left after expenses, savings deposits and loan payments (Home hero). */
  remaining: number;
}

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

/** Same rules as AppState.totals in the Flutter app: only live (non-archived) subcategories count. */
export function monthTotals(d: MonthData): Totals {
  const live = new Set(d.subcategories.filter((s) => !s.archived).map((s) => s.id));
  const income = sum(d.income);
  const planned = d.plans.filter((p) => live.has(p.subcategoryId)).reduce((s, p) => s + p.planned, 0);
  const spent = sum(d.expenses.filter((e) => live.has(e.subcategoryId)));
  const saved = sum(d.deposits.filter((e) => live.has(e.subcategoryId)));
  const debtPaid = sum(d.loanPayments);
  return { income, planned, spent, saved, debtPaid, remaining: income - spent - saved - debtPaid };
}

export type EnvelopeState = "ok" | "warn" | "over";

export interface Envelope {
  category: Category;
  planned: number;
  spent: number;
  state: EnvelopeState;
}

/** Spend and monthly categories with a plan or activity this month, in sort order. */
export function envelopes(d: MonthData, warnAt = 0.8): Envelope[] {
  const subToCat = new Map(d.subcategories.filter((s) => !s.archived).map((s) => [s.id, s.categoryId]));
  const planned = new Map<string, number>();
  const spent = new Map<string, number>();
  for (const p of d.plans) {
    const c = subToCat.get(p.subcategoryId);
    if (c) planned.set(c, (planned.get(c) ?? 0) + p.planned);
  }
  for (const e of d.expenses) {
    const c = subToCat.get(e.subcategoryId);
    if (c) spent.set(c, (spent.get(c) ?? 0) + e.amount);
  }
  return d.categories
    .filter((c) => c.type !== "savings")
    .map((category) => {
      const p = planned.get(category.id) ?? 0;
      const s = spent.get(category.id) ?? 0;
      const state: EnvelopeState = p > 0 && s > p ? "over" : p > 0 && s / p >= warnAt ? "warn" : "ok";
      return { category, planned: p, spent: s, state };
    })
    .filter((e) => e.planned > 0 || e.spent > 0)
    .sort((a, b) => a.category.sortOrder - b.category.sortOrder);
}

/** Safe daily spend for the rest of the month; null when the month is over. */
export function perDay(remaining: number, daysLeft: number): number | null {
  if (daysLeft <= 0) return null;
  return Math.max(0, remaining) / daysLeft;
}

export interface BillDue {
  bill: RecurringBill;
  inDays: number;
}

/** Next due dates from today, soonest first. */
export function upcomingBills(bills: RecurringBill[], today: Date, limit = 3): BillDue[] {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dueIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  return bills
    .map((bill) => {
      let due = dueIn(t.getFullYear(), t.getMonth(), bill.dayOfMonth);
      if (due < t) due = dueIn(t.getFullYear(), t.getMonth() + 1, bill.dayOfMonth);
      return { bill, inDays: Math.round((due.getTime() - t.getTime()) / 86_400_000) };
    })
    .sort((a, b) => a.inDays - b.inDays)
    .slice(0, limit);
}

export interface PotView {
  pot: Subcategory;
  balance: number;
  target?: number;
  progress?: number;
}

export function pots(d: MonthData, balances: PotBalance[]): PotView[] {
  const savingsCats = new Set(d.categories.filter((c) => c.type === "savings").map((c) => c.id));
  const byId = new Map(balances.map((b) => [b.subcategoryId, b.balance]));
  return d.subcategories
    .filter((s) => savingsCats.has(s.categoryId) && !s.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((pot) => {
      const balance = byId.get(pot.id) ?? 0;
      const target = pot.targetAmount && pot.targetAmount > 0 ? pot.targetAmount : undefined;
      return { pot, balance, target, progress: target ? Math.min(1, balance / target) : undefined };
    });
}

export function loanProgress(l: Loan): number | null {
  if (l.type === "installment" && l.totalInstallments && l.totalInstallments > 0) {
    return Math.min(1, (l.paidInstallments ?? 0) / l.totalInstallments);
  }
  if (l.originalAmount > 0) return Math.min(1, Math.max(0, 1 - l.remainingBalance / l.originalAmount));
  return null;
}

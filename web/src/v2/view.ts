// Derived views for screens (all amounts in agorot).
import { periodTotals } from "./schema";
import type { Bill, Debt, Envelope, Group, Period, Tx } from "./client";

export const liveSet = (envs: Envelope[]) => new Set(envs.filter((e) => !e.archived).map((e) => e.id));

export function totals(txs: Tx[], _envs?: Envelope[]) {
  return periodTotals(txs);
}

/** Monthly payments of active loans: committed money the plan must leave room for. */
export const debtMonthly = (debts: Debt[]) =>
  debts.filter((d) => d.status === "active" && d.remaining > 0).reduce((a, d) => a + (d.monthlyPayment ?? 0), 0);

/** Loans already paid in this month's transactions. */
export const debtsPaid = (monthTx: Tx[]) => new Set(monthTx.filter((t) => t.type === "loanPayment" && t.debtId).map((t) => t.debtId!));

export type RowState = "ok" | "warn" | "over";
export interface GroupRow { group: Group; planned: number; spent: number; state: RowState }

export function groupRows(groups: Group[], envs: Envelope[], txs: Tx[], period: Period | null, warnAt = 0.8): GroupRow[] {
  const envGroup = new Map(envs.map((e) => [e.id, e.groupId]));
  const live = liveSet(envs);
  const planned = new Map<string, number>();
  const spent = new Map<string, number>();
  for (const [envId, line] of Object.entries(period?.plan ?? {})) {
    const g = live.has(envId) ? envGroup.get(envId) : undefined;
    if (g) planned.set(g, (planned.get(g) ?? 0) + (line.amount || 0));
  }
  for (const t of txs) {
    if (t.type !== "expense" || !t.envelopeId) continue;
    const g = envGroup.get(t.envelopeId);
    if (g) spent.set(g, (spent.get(g) ?? 0) + t.amount);
  }
  return groups
    .filter((g) => g.kind !== "savings")
    .map((group) => {
      const p = planned.get(group.id) ?? 0, sp = spent.get(group.id) ?? 0;
      const state: RowState = p > 0 && sp > p ? "over" : p > 0 && sp / p >= warnAt ? "warn" : "ok";
      return { group, planned: p, spent: sp, state };
    })
    .filter((r) => (r.planned > 0 && !r.group.archived) || r.spent > 0);
}

/** The Flutter app's automatic "Leftover" pot; the web app has no rollover, so an empty one is hidden. */
export const isLeftoverPot = (e: Envelope) => ["остаток", "leftover"].includes(e.name.trim().toLowerCase());

export function savingsPots(groups: Group[], envs: Envelope[]) {
  const savings = new Set(groups.filter((g) => g.kind === "savings").map((g) => g.id));
  return envs
    .filter((e) => savings.has(e.groupId) && !e.archived && !(isLeftoverPot(e) && !e.balance))
    .map((e) => ({ env: e, balance: e.balance ?? 0, progress: e.target ? Math.min(1, (e.balance ?? 0) / e.target) : undefined }));
}

/** A bill counts as paid this month when an expense in its subcategory covers ~90% of it, or a note names it. */
export function billPaid(bill: Bill, monthTx: Tx[]): boolean {
  const name = bill.name.trim().toLowerCase();
  return monthTx.some((t) => t.type === "expense" && (
    (bill.envelopeId && t.envelopeId === bill.envelopeId && t.amount >= bill.amount * 0.9)
    || (name.length > 2 && (t.note ?? "").toLowerCase().includes(name))));
}

export function upcoming(bills: Bill[], today: Date, n = 3) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dueIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  return bills
    .map((bill) => {
      let due = dueIn(t.getFullYear(), t.getMonth(), bill.dayOfMonth);
      if (due < t) due = dueIn(t.getFullYear(), t.getMonth() + 1, bill.dayOfMonth);
      return { bill, inDays: Math.round((due.getTime() - t.getTime()) / 86_400_000) };
    })
    .sort((a, b) => a.inDays - b.inDays)
    .slice(0, n);
}

export interface RecurringItem { env: Envelope; group?: Group; amount: number; day: number; inDays: number; postedThisMonth: boolean }

/** Monthly payments set on subcategories, next one first. Posted this month → its next date is next month. */
export function recurringItems(envs: Envelope[], groups: Group[], today: Date): RecurringItem[] {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const month = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  const dueIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()));
  const grp = new Map(groups.map((g) => [g.id, g]));
  return envs
    .filter((e) => e.recurring && !e.archived)
    .map((env) => {
      const r = env.recurring!;
      const posted = (r.lastPosted ?? "") >= month;
      let due = dueIn(t.getFullYear(), t.getMonth(), r.day);
      if (posted || due < t || (r.since ?? "") > month) due = dueIn(t.getFullYear(), t.getMonth() + 1, r.day);
      return { env, group: grp.get(env.groupId), amount: r.amount, day: r.day, inDays: Math.round((due.getTime() - t.getTime()) / 86_400_000), postedThisMonth: posted };
    })
    .sort((x, y) => x.inDays - y.inDays);
}

/** Envelopes most used recently first, for quick-add chips. */
export function recentEnvelopes(txs: Tx[], envs: Envelope[], type: "expense" | "deposit", groups: Group[]): Envelope[] {
  const kindOk = new Set(groups.filter((g) => (type === "deposit" ? g.kind === "savings" : g.kind !== "savings")).map((g) => g.id));
  const score = new Map<string, number>();
  for (const t of txs) if (t.type === type && t.envelopeId) score.set(t.envelopeId, (score.get(t.envelopeId) ?? 0) + 1);
  return envs
    .filter((e) => !e.archived && kindOk.has(e.groupId) && !(type === "deposit" && isLeftoverPot(e)))
    .sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || a.order - b.order);
}

export function matchesSearch(t: Tx, q: string, names: Map<string, string>): boolean {
  if (!q) return true;
  const hay = [t.note ?? "", ...t.tags.map((x) => `#${x}`), names.get(t.envelopeId ?? "") ?? "", names.get(t.sourceId ?? "") ?? ""]
    .join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

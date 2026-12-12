// Multi-year analysis (Budget → Годы). Pure functions over month summaries; amounts in agorot.
import type { PeriodSummary } from "./schema";
import type { Envelope, Group, Period } from "./client";

export interface MonthPoint {
  id: string;                     // "2023-04"
  spent: number;                  // expenses (no savings, no loan payments)
  debtPaid: number;
  income: number | null;          // null: income wasn't recorded that month (old books)
  byEnv: Record<string, number>;  // expense per subcategory
}

/** Months that have data, oldest first. The current month comes from live transactions. */
export function monthSeries(periods: Period[], current: string, currentSummary?: PeriodSummary): MonthPoint[] {
  const out: MonthPoint[] = [];
  for (const p of periods) {
    if (p.id > current) continue;
    const s = p.id === current && currentSummary ? currentSummary : p.summary;
    if (!s || (s.spent === 0 && s.income === 0 && s.debtPaid === 0)) continue;
    const byEnv: Record<string, number> = {};
    for (const [id, v] of Object.entries(s.byEnvelope ?? {})) if (v.spent) byEnv[id] = v.spent;
    out.push({ id: p.id, spent: s.spent, debtPaid: s.debtPaid, income: p.incomeTracked === false ? null : s.income, byEnv });
  }
  if (currentSummary && !periods.some((p) => p.id === current) && currentSummary.spent > 0)
    out.push({ id: current, spent: currentSummary.spent, debtPaid: currentSummary.debtPaid, income: currentSummary.income, byEnv: Object.fromEntries(Object.entries(currentSummary.byEnvelope).map(([k, v]) => [k, v.spent])) });
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export interface Node {
  id: string;
  name: string;
  color: string;
  icon: string;
  envIds: string[];        // subcategories it sums
  loans?: boolean;         // sums loan payments instead
  children: Node[];
  hidden?: boolean;        // archived category (kept for history)
}

export const LOANS_ID = "__loans";
export const OTHER_ID = "__other";

/** Spending categories → subcategories, plus loan payments and anything not in the catalog. */
export function categoryTree(groups: Group[], envs: Envelope[], series: MonthPoint[], labels: { loans: string; other: string }): Node[] {
  const spendGroups = groups.filter((g) => g.kind !== "savings");
  const known = new Set<string>();
  const nodes: Node[] = spendGroups.map((g) => {
    const children = envs.filter((e) => e.groupId === g.id).map((e) => {
      known.add(e.id);
      return { id: e.id, name: e.name, color: g.color, icon: g.icon, envIds: [e.id], children: [], hidden: e.archived };
    });
    return { id: g.id, name: g.name, color: g.color, icon: g.icon, envIds: children.map((c) => c.id), children, hidden: g.archived };
  });
  const savings = new Set(envs.filter((e) => groups.find((g) => g.id === e.groupId)?.kind === "savings").map((e) => e.id));
  const orphan = new Set<string>();
  for (const m of series) for (const id of Object.keys(m.byEnv)) if (!known.has(id) && !savings.has(id)) orphan.add(id);
  if (orphan.size) nodes.push({ id: OTHER_ID, name: labels.other, color: "#a69c8c", icon: "more", envIds: [...orphan], children: [] });
  if (series.some((m) => m.debtPaid > 0)) nodes.push({ id: LOANS_ID, name: labels.loans, color: "#a69c8c", icon: "account_balance", envIds: [], loans: true, children: [] });
  return nodes;
}

export const nodeValue = (m: MonthPoint, n: Node) => n.loans ? m.debtPaid : n.envIds.reduce((a, id) => a + (m.byEnv[id] ?? 0), 0);
/** Total spending of a month as the analysis sees it: expenses + loan payments. */
export const monthTotal = (m: MonthPoint) => m.spent + m.debtPaid;

export interface YearAgg { year: string; months: number; spent: number; income: number; incomeMonths: number; spentWithIncome: number }

export function yearAggs(series: MonthPoint[]): YearAgg[] {
  const map = new Map<string, YearAgg>();
  for (const m of series) {
    const y = m.id.slice(0, 4);
    const a = map.get(y) ?? { year: y, months: 0, spent: 0, income: 0, incomeMonths: 0, spentWithIncome: 0 };
    a.months++; a.spent += monthTotal(m);
    if (m.income !== null && m.income > 0) { a.income += m.income; a.incomeMonths++; a.spentWithIncome += monthTotal(m); }
    map.set(y, a);
  }
  return [...map.values()].sort((a, b) => a.year.localeCompare(b.year));
}

export type Mode = "avg" | "total";

/** Value of a category in a year: total, or average per month with data (fair for partial years). */
export function yearValue(series: MonthPoint[], year: string, n: Node | null, mode: Mode): number {
  const ms = series.filter((m) => m.id.startsWith(year));
  if (!ms.length) return 0;
  const sum = ms.reduce((a, m) => a + (n ? nodeValue(m, n) : monthTotal(m)), 0);
  return mode === "avg" ? Math.round(sum / ms.length) : sum;
}

/** Savings rate over months where income was recorded: (income − spending) / income. */
export function savingsRate(series: MonthPoint[]): number | null {
  const ms = series.filter((m) => m.income !== null && m.income > 0);
  const inc = ms.reduce((a, m) => a + m.income!, 0);
  if (!inc) return null;
  return (inc - ms.reduce((a, m) => a + monthTotal(m), 0)) / inc;
}

/** Compound yearly growth between two values over `years` years. */
export function cagr(from: number, to: number, years: number): number | null {
  if (from <= 0 || to <= 0 || years <= 0) return null;
  return Math.pow(to / from, 1 / years) - 1;
}

/** Years with at least `min` months of data — the ones fair to compare. */
export const fullYears = (aggs: YearAgg[], min = 10) => aggs.filter((a) => a.months >= min).map((a) => a.year);

export interface Change { node: Node; a: number; b: number; diff: number; pct: number | null }

/** Category changes between two years (avg per month), biggest moves first. */
export function compareYears(series: MonthPoint[], nodes: Node[], ya: string, yb: string): Change[] {
  return nodes
    .map((node) => {
      const a = yearValue(series, ya, node, "avg"), b = yearValue(series, yb, node, "avg");
      return { node, a, b, diff: b - a, pct: a > 0 ? (b - a) / a : null };
    })
    .filter((c) => c.a > 0 || c.b > 0)
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
}

/** 12 × years grid of one category's monthly spending (null where there's no month). */
export function monthGrid(series: MonthPoint[], n: Node | null, years: string[]): (number | null)[][] {
  const byId = new Map(series.map((m) => [m.id, m]));
  return years.map((y) => Array.from({ length: 12 }, (_, i) => {
    const m = byId.get(`${y}-${String(i + 1).padStart(2, "0")}`);
    return m ? (n ? nodeValue(m, n) : monthTotal(m)) : null;
  }));
}

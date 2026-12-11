// Firestore schema v2 — see docs/SCHEMA_V2.md. Money is integer agorot.

export type GroupKind = "monthly" | "spend" | "savings";
export type TxType = "expense" | "income" | "deposit" | "withdrawal" | "adjustment" | "loanPayment";

export const SHARED = "shared";

export interface GroupDoc {
  name: string;
  color: string;
  icon: string;
  kind: GroupKind;
  order: number;
  archived: boolean;
  target?: number;
}

export interface EnvelopeDoc {
  groupId: string;
  name: string;
  order: number;
  archived: boolean;
  target?: number;
  targetDate?: Date;
  includeInTotal: boolean;
  openingBalance: number;
}

export interface PlanLine {
  amount: number;
  name?: string;
}

export interface PeriodDoc {
  status: string;
  notes?: string;
  leftoverFromPrior: number;
  plan: Record<string, PlanLine>;
}

export interface TxDoc {
  type: TxType;
  amount: number;
  date: Date;
  monthId: string;
  envelopeId?: string;
  sourceId?: string;
  debtId?: string;
  reducesBalance?: boolean;
  memberId: string;
  note?: string;
  tags: string[];
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
  migratedFrom?: string;
}

export interface IncomeSourceDoc {
  name: string;
  order: number;
  archived: boolean;
}

export interface BillDoc {
  name: string;
  amount: number;
  dayOfMonth: number;
  envelopeId?: string;
  active: boolean;
}

export interface DebtDoc {
  name: string;
  kind: "installment" | "balance";
  original: number;
  monthlyPayment?: number;
  totalInstallments?: number;
  dueDay?: number;
  interestRate?: number;
  note?: string;
  status: "active" | "paidOff" | "archived";
  order: number;
  openingRemaining: number;
  openingPaidInstallments: number;
}

export const toAgorot = (shekels: number): number => Math.round(shekels * 100);

/** "#шабат купили хлеб #Школа" → ["шабат", "школа"] */
export function tagsFromNote(note?: string): string[] {
  if (!note) return [];
  const out = new Set<string>();
  for (const m of note.matchAll(/#([\p{L}\p{N}_-]+)/gu)) out.add(m[1]!.toLowerCase());
  return [...out];
}

/**
 * Month totals. Every transaction counts, archived subcategories included, so hiding or
 * deleting a category never rewrites past months. `liveEnvelopes` reproduces the old
 * Flutter rule (archived excluded) and is only used to reconcile the migration.
 */
export function periodTotals(txs: Pick<TxDoc, "type" | "amount" | "envelopeId">[], liveEnvelopes?: Set<string>) {
  let income = 0, spent = 0, saved = 0, debtPaid = 0;
  const live = (id?: string) => !liveEnvelopes || (id !== undefined && liveEnvelopes.has(id));
  for (const t of txs) {
    if (t.type === "income") income += t.amount;
    else if (t.type === "expense" && live(t.envelopeId)) spent += t.amount;
    else if (t.type === "deposit" && live(t.envelopeId)) saved += t.amount;
    else if (t.type === "loanPayment") debtPaid += t.amount;
  }
  return { income, spent, saved, debtPaid, remaining: income - spent - saved - debtPaid };
}

/** Pot balance = deposits − withdrawals + adjustments (+ opening). */
export function potBalance(txs: Pick<TxDoc, "type" | "amount">[], opening = 0): number {
  return txs.reduce((b, t) =>
    t.type === "deposit" ? b + t.amount
    : t.type === "withdrawal" ? b - t.amount
    : t.type === "adjustment" ? b + t.amount
    : b, opening);
}

export function debtState(d: Pick<DebtDoc, "kind" | "openingRemaining" | "openingPaidInstallments">,
  payments: Pick<TxDoc, "amount" | "reducesBalance">[]) {
  const reducing = payments.filter((p) => p.reducesBalance !== false);
  const remaining = Math.max(0, d.openingRemaining - reducing.reduce((s, p) => s + p.amount, 0));
  const paidInstallments = d.kind === "installment" ? d.openingPaidInstallments + reducing.length : 0;
  return { remaining, paidInstallments };
}

export interface PeriodSummary {
  income: number; spent: number; saved: number; debtPaid: number; planned: number; remaining: number;
  byEnvelope: Record<string, { spent: number; saved: number }>;
  byMember: Record<string, number>;
}

/** Full month summary. Must match functions/v2.js periodSummary(). */
export function periodSummary(
  txs: Pick<TxDoc, "type" | "amount" | "envelopeId" | "memberId">[],
  liveEnvelopes: Set<string>,
  plan: Record<string, { amount: number }> = {},
): PeriodSummary {
  const t = periodTotals(txs);
  const byEnvelope: PeriodSummary["byEnvelope"] = {};
  const byMember: PeriodSummary["byMember"] = {};
  for (const x of txs) {
    if (!x.envelopeId) continue;
    if (x.type === "expense") {
      (byEnvelope[x.envelopeId] ??= { spent: 0, saved: 0 }).spent += x.amount;
      byMember[x.memberId || SHARED] = (byMember[x.memberId || SHARED] ?? 0) + x.amount;
    } else if (x.type === "deposit") {
      (byEnvelope[x.envelopeId] ??= { spent: 0, saved: 0 }).saved += x.amount;
    }
  }
  const planned = Object.entries(plan).reduce((a, [id, l]) => a + (liveEnvelopes.has(id) ? l.amount : 0), 0);
  return { ...t, planned, byEnvelope, byMember };
}

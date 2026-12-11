// Pure v1 → v2 transform plus reconciliation. No Firestore I/O here: the script in
// web/scripts/migrate-v2.ts reads the dump, calls migrate(), and writes `docs`.
// Dates in v1 are local ISO strings without a zone; run with TZ=Asia/Jerusalem.

import { argbToHex } from "../lib/money";
import { monthIdOf } from "../lib/month";
import {
  debtState, periodSummary, periodTotals, potBalance, SHARED, tagsFromNote, toAgorot,
  type BillDoc, type DebtDoc, type EnvelopeDoc, type GroupDoc, type IncomeSourceDoc, type PeriodDoc, type TxDoc,
} from "./schema";

type Raw = Record<string, unknown>;
export interface RawDoc { id: string; data: Raw }

export interface V1Month extends RawDoc {
  plans: RawDoc[];
  expenses: RawDoc[];
  deposits: RawDoc[];
  incomeEntries: RawDoc[];
  incomeSources: RawDoc[];
  potBalances: RawDoc[];
  loanPayments: RawDoc[];
}

export interface V1Dump {
  householdId: string;
  categories: RawDoc[];
  subcategories: RawDoc[];
  recurringBills: RawDoc[];
  loans: RawDoc[];
  months: V1Month[];
}

export interface OutDoc { path: string; data: object }

export interface ReconLine { scope: string; field: string; v1: number; v2: number; ok: boolean }

export interface MigrationResult {
  docs: OutDoc[];
  recon: ReconLine[];
  warnings: string[];
  counts: Record<string, number>;
}

const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const optN = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const name = (d: Raw) => (s(d.nameRu).trim() || s(d.nameEn).trim() || "—");
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function parseDate(v: unknown, fallback: Date): Date {
  if (typeof v !== "string" || !v) return fallback;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? fallback : d;
}
const monthStart = (m: string) => new Date(`${m}-01T12:00:00`);
function monthEnd(m: string): Date {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return new Date(y, mo, 0, 12, 0, 0);
}

export function migrate(v1: V1Dump, now = new Date()): MigrationResult {
  const h = `households/${v1.householdId}`;
  const docs: OutDoc[] = [];
  const warnings: string[] = [];
  const put = (path: string, data: object) => docs.push({ path: `${h}/${path}`, data: clean(data) });

  // Groups and envelopes keep their v1 ids.
  for (const c of v1.categories) {
    const d = c.data;
    const kind = (["monthly", "spend", "savings"].includes(s(d.type)) ? s(d.type) : "spend") as GroupDoc["kind"];
    put(`groups/${c.id}`, {
      name: name(d), color: argbToHex(n(d.colorValue) || 0xffbdbdbd), icon: s(d.iconKey) || "category",
      kind, order: n(d.sortOrder), archived: false, target: optN(d.targetAmount) !== undefined ? toAgorot(n(d.targetAmount)) : undefined,
    } satisfies GroupDoc);
  }
  const groupIds = new Set(v1.categories.map((c) => c.id));
  const envelopeIds = new Set<string>();
  const liveEnvelopes = new Set<string>();
  for (const sc of v1.subcategories) {
    const d = sc.data;
    if (!groupIds.has(s(d.categoryId))) warnings.push(`subcategory ${sc.id}: unknown category ${s(d.categoryId)}`);
    envelopeIds.add(sc.id);
    if (d.archived !== true) liveEnvelopes.add(sc.id);
    const targetDate = typeof d.targetDate === "string" ? parseDate(d.targetDate, now) : undefined;
    put(`envelopes/${sc.id}`, {
      groupId: s(d.categoryId), name: name(d), order: n(d.sortOrder), archived: d.archived === true,
      target: optN(d.targetAmount) !== undefined ? toAgorot(n(d.targetAmount)) : undefined,
      targetDate, includeInTotal: d.includeInTotal !== false, openingBalance: 0,
    } satisfies EnvelopeDoc);
  }

  for (const b of v1.recurringBills) {
    const d = b.data;
    put(`bills/${b.id}`, {
      name: s(d.name), amount: toAgorot(n(d.amount)), dayOfMonth: n(d.dayOfMonth) || 1,
      envelopeId: s(d.subcategoryId) || undefined, active: true,
    } satisfies BillDoc);
  }

  // Income sources were per month in v1: merge by name, remember id mapping.
  const sourceByName = new Map<string, string>();
  const sourceMap = new Map<string, string>(); // `${monthId}/${v1Id}` → v2 id
  let sourceOrder = 0;
  for (const m of [...v1.months].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const src of m.incomeSources) {
      const nm = name(src.data);
      const key = nm.toLowerCase();
      let id = sourceByName.get(key);
      if (!id) {
        id = src.id;
        sourceByName.set(key, id);
        put(`incomeSources/${id}`, { name: nm, order: n(src.data.sortOrder) || sourceOrder++, archived: false } satisfies IncomeSourceDoc);
      }
      sourceMap.set(`${m.id}/${src.id}`, id);
    }
  }

  const tx = (id: string, t: Omit<TxDoc, "createdAt" | "updatedAt" | "tags"> & { createdAt?: Date; tags?: string[] }) => {
    const created = t.createdAt ?? t.date;
    put(`transactions/${id}`, { ...t, tags: t.tags ?? tagsFromNote(t.note), createdAt: created, updatedAt: now } satisfies TxDoc);
    return t;
  };

  const allTx: (Pick<TxDoc, "type" | "amount" | "envelopeId" | "debtId" | "reducesBalance" | "monthId" | "memberId">)[] = [];
  const recon: ReconLine[] = [];
  const line = (scope: string, field: string, v1v: number, v2v: number) =>
    recon.push({ scope, field, v1: v1v, v2: v2v, ok: Math.abs(v1v - v2v) <= 1 });

  // Pot balance chain, month by month.
  const runningPot = new Map<string, number>();
  const lastPotBalance = new Map<string, number>();
  const months = [...v1.months].sort((a, b) => a.id.localeCompare(b.id));

  for (const m of months) {
    const md = m.data;
    const plan: PeriodDoc["plan"] = {};
    for (const p of m.plans) {
      const pn = s(p.data.nameRu).trim() || s(p.data.nameEn).trim();
      plan[p.id] = clean({ amount: toAgorot(n(p.data.planned)), name: pn || undefined });
    }
    put(`periods/${m.id}`, {
      status: s(md.status) || "active", notes: s(md.notes) || undefined,
      leftoverFromPrior: toAgorot(n(md.leftoverFromPrior)), plan,
    } satisfies PeriodDoc);

    const monthTx: typeof allTx = [];
    const add = (id: string, t: Parameters<typeof tx>[1]) => monthTx.push(tx(id, t));
    const who = (d: Raw) => s(d.createdBy) || SHARED;
    const path = (col: string, id: string) => `${h}/months/${m.id}/${col}/${id}`;

    for (const e of m.expenses) {
      const d = e.data;
      if (!envelopeIds.has(s(d.subcategoryId))) warnings.push(`expense ${m.id}/${e.id}: unknown subcategory`);
      add(`e_${e.id}`, {
        type: "expense", amount: toAgorot(n(d.amount)), date: parseDate(d.date, monthStart(m.id)), monthId: m.id,
        envelopeId: s(d.subcategoryId), memberId: who(d), createdBy: s(d.createdBy) || undefined,
        note: s(d.note) || undefined, createdAt: parseDate(d.createdAt, parseDate(d.date, monthStart(m.id))),
        migratedFrom: path("expenses", e.id),
      });
    }
    const depositsByPot = new Map<string, number>();
    for (const e of m.deposits) {
      const d = e.data;
      const amount = toAgorot(n(d.amount));
      depositsByPot.set(s(d.subcategoryId), (depositsByPot.get(s(d.subcategoryId)) ?? 0) + amount);
      add(`d_${e.id}`, {
        type: "deposit", amount, date: parseDate(d.date, monthStart(m.id)), monthId: m.id,
        envelopeId: s(d.subcategoryId), memberId: who(d), createdBy: s(d.createdBy) || undefined,
        note: s(d.note) || undefined, createdAt: parseDate(d.createdAt, parseDate(d.date, monthStart(m.id))),
        migratedFrom: path("deposits", e.id),
      });
    }
    for (const e of m.incomeEntries) {
      const d = e.data;
      const sourceId = sourceMap.get(`${m.id}/${s(d.sourceId)}`) ?? (s(d.sourceId) || undefined);
      if (!sourceMap.has(`${m.id}/${s(d.sourceId)}`)) warnings.push(`income ${m.id}/${e.id}: source ${s(d.sourceId)} not found in that month`);
      const date = parseDate(d.createdAt, monthStart(m.id));
      add(`i_${e.id}`, {
        type: "income", amount: toAgorot(n(d.amount)),
        // createdAt can fall outside the month when logged late; keep it inside for display.
        date: monthIdOf(date) === m.id ? date : monthStart(m.id),
        monthId: m.id, sourceId, memberId: who(d), createdBy: s(d.createdBy) || undefined,
        note: s(d.note) || undefined, createdAt: date, migratedFrom: path("incomeEntries", e.id),
      });
    }
    for (const e of m.loanPayments) {
      const d = e.data;
      add(`p_${e.id}`, {
        type: "loanPayment", amount: toAgorot(n(d.amount)), date: parseDate(d.date, monthStart(m.id)), monthId: m.id,
        debtId: s(d.loanId), reducesBalance: d.reducesBalance !== false, memberId: who(d),
        createdBy: s(d.createdBy) || undefined, note: s(d.note) || undefined,
        createdAt: parseDate(d.createdAt, parseDate(d.date, monthStart(m.id))), migratedFrom: path("loanPayments", e.id),
      });
    }

    // Pots: v1 stored only monthly counters for opening balance and withdrawals.
    const potsThisMonth = new Set([...m.potBalances.map((p) => p.id), ...depositsByPot.keys()]);
    const pbById = new Map(m.potBalances.map((p) => [p.id, p.data]));
    for (const pot of potsThisMonth) {
      let running = runningPot.get(pot) ?? 0;
      const pb = pbById.get(pot);
      if (pb) {
        const opening = toAgorot(n(pb.openingBalance));
        if (opening !== running) {
          add(`a_${m.id}_${pot}`, {
            type: "adjustment", amount: opening - running, date: new Date(`${m.id}-01T00:00:00`), monthId: m.id,
            envelopeId: pot, memberId: SHARED, note: running === 0 ? "Начальный остаток" : "Корректировка остатка",
            tags: [], migratedFrom: path("potBalances", pot),
          });
          running = opening;
        }
      }
      running += depositsByPot.get(pot) ?? 0;
      if (pb) {
        const withdrawn = toAgorot(n(pb.withdrawn));
        if (withdrawn > 0) {
          add(`w_${m.id}_${pot}`, {
            type: "withdrawal", amount: withdrawn, date: monthEnd(m.id), monthId: m.id, envelopeId: pot,
            memberId: SHARED, note: "Снятия за месяц", tags: [], migratedFrom: path("potBalances", pot),
          });
          running -= withdrawn;
        }
        const closing = optN(pb.balance) !== undefined ? toAgorot(n(pb.balance)) : running;
        if (closing !== running) {
          add(`c_${m.id}_${pot}`, {
            type: "adjustment", amount: closing - running, date: monthEnd(m.id), monthId: m.id, envelopeId: pot,
            memberId: SHARED, note: "Корректировка остатка", tags: [], migratedFrom: path("potBalances", pot),
          });
          warnings.push(`pot ${pot} in ${m.id}: v1 balance differs from opening+deposits−withdrawals by ${(closing - running) / 100} ₪ (corrected)`);
          running = closing;
        }
        lastPotBalance.set(pot, toAgorot(n(pb.balance)));
      }
      runningPot.set(pot, running);
    }

    // Reconcile the month against the same entries read the v1 way.
    const v1Income = m.incomeEntries.reduce((a, e) => a + toAgorot(n(e.data.amount)), 0);
    const v1Spent = m.expenses.filter((e) => liveEnvelopes.has(s(e.data.subcategoryId))).reduce((a, e) => a + toAgorot(n(e.data.amount)), 0);
    const v1Saved = m.deposits.filter((e) => liveEnvelopes.has(s(e.data.subcategoryId))).reduce((a, e) => a + toAgorot(n(e.data.amount)), 0);
    const v1Debt = m.loanPayments.reduce((a, e) => a + toAgorot(n(e.data.amount)), 0);
    const v2 = periodTotals(monthTx, liveEnvelopes);
    line(m.id, "income", v1Income, v2.income);
    line(m.id, "spent", v1Spent, v2.spent);
    line(m.id, "saved", v1Saved, v2.saved);
    line(m.id, "debtPaid", v1Debt, v2.debtPaid);
    allTx.push(...monthTx);
  }

  for (const [pot, v1Balance] of lastPotBalance) {
    const v2Balance = potBalance(allTx.filter((t) => t.envelopeId === pot));
    line(`pot ${pot}`, "balance", v1Balance, v2Balance);
  }

  // Debts: choose opening values so replaying v1 payments lands on v1's current state.
  for (const l of v1.loans) {
    const d = l.data;
    const payments = allTx.filter((t) => t.type === "loanPayment" && t.debtId === l.id);
    const reducing = payments.filter((p) => p.reducesBalance !== false);
    const kind = s(d.type) === "installment" ? "installment" : "balance";
    const remaining = toAgorot(n(d.remainingBalance));
    const debt: DebtDoc = {
      name: s(d.name), kind, original: toAgorot(n(d.originalAmount)),
      monthlyPayment: optN(d.monthlyPayment) !== undefined ? toAgorot(n(d.monthlyPayment)) : undefined,
      totalInstallments: optN(d.totalInstallments), dueDay: optN(d.dueDayOfMonth), interestRate: optN(d.interestRate),
      note: s(d.note) || undefined,
      status: (["active", "paidOff", "archived"].includes(s(d.status)) ? s(d.status) : "active") as DebtDoc["status"],
      order: n(d.sortOrder),
      openingRemaining: remaining + reducing.reduce((a, p) => a + p.amount, 0),
      openingPaidInstallments: kind === "installment" ? Math.max(0, n(d.paidInstallments) - reducing.length) : 0,
    };
    put(`debts/${l.id}`, debt);
    const st = debtState(debt, payments);
    line(`debt ${l.id}`, "remaining", remaining, st.remaining);
    if (kind === "installment") line(`debt ${l.id}`, "paidInstallments", n(d.paidInstallments), st.paidInstallments);
  }

  // Aggregates, so v2 is complete without waiting for Cloud Functions (same formulas).
  const doc = (p: string) => docs.find((d) => d.path === `${h}/${p}`)?.data as Record<string, unknown> | undefined;
  for (const m of months) {
    const period = doc(`periods/${m.id}`);
    if (period) period.summary = periodSummary(allTx.filter((t) => t.monthId === m.id), liveEnvelopes, period.plan as PeriodDoc["plan"]);
  }
  for (const id of envelopeIds) {
    const env = doc(`envelopes/${id}`);
    const potTx = allTx.filter((t) => t.envelopeId === id && t.type !== "expense");
    if (env && potTx.length) env.balance = potBalance(potTx);
  }
  for (const l of v1.loans) {
    const debt = doc(`debts/${l.id}`) as unknown as DebtDoc | undefined;
    if (!debt) continue;
    const st = debtState(debt, allTx.filter((t) => t.type === "loanPayment" && t.debtId === l.id));
    Object.assign(debt, st);
  }

  docs.push({ path: h, data: { schemaVersion: 2, v2MigratedAt: now } });

  const counts: Record<string, number> = {};
  for (const d of docs) {
    const col = d.path.slice(h.length + 1).split("/")[0] || "household";
    counts[col] = (counts[col] ?? 0) + 1;
  }
  return { docs, recon, warnings, counts };
}

/**
 * Re-running the migration after the family has used the web app: keep what was
 * changed there. Existing v2 documents are left alone, except the pot history that
 * the script synthesises from v1 monthly counters (a_/w_/c_ transactions), which
 * must follow v1. New v1 documents are added.
 */
export function selectWrites(docs: OutDoc[], existing: Set<string>, overwrite: boolean): OutDoc[] {
  if (overwrite) return docs;
  return docs.filter((d) =>
    !existing.has(d.path)
    || /\/transactions\/[awc]_/.test(d.path)
    || d.path.split("/").length === 2); // the household doc itself (written with merge)
}

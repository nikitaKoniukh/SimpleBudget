// v2 read/write layer for the web app. Money in agorot; convert only for display.
import {
  addDoc, collection, deleteDoc, deleteField, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where,
  type QueryConstraint,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { db } from "../lib/firebase";
import type { DebtDoc, GroupKind, PeriodSummary, PlanLine, TxType } from "./schema";
import { tagsFromNote } from "./schema";
import { DEMO } from "../data/demo";
import * as demo from "./demo";

type Raw = Record<string, unknown>;
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const optN = (v: unknown) => (typeof v === "number" ? v : undefined);
const date = (v: unknown): Date => (v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : new Date(0));

export interface Group { id: string; name: string; color: string; icon: string; kind: GroupKind; order: number; archived: boolean }
/** A subcategory paid every month on a fixed day: the server posts the expense that morning. */
export interface Recurring { day: number; amount: number; since?: string; lastPosted?: string; memberId?: string }
export interface Envelope { id: string; groupId: string; name: string; order: number; archived: boolean; target?: number; targetDate?: Date; includeInTotal: boolean; balance?: number; recurring?: Recurring }
export interface Period { id: string; status: string; leftoverFromPrior: number; plan: Record<string, PlanLine>; summary?: PeriodSummary; imported?: string; incomeTracked?: boolean }
export interface Tx {
  id: string; type: TxType; amount: number; date: Date; monthId: string; envelopeId?: string; sourceId?: string;
  debtId?: string; reducesBalance?: boolean; memberId: string; note?: string; tags: string[]; createdBy?: string;
  linkedTx?: string; // the other half of a pair (withdrawal from a pot ↔ income it was credited as)
  pending: boolean; // not yet confirmed by the server (offline)
}
export interface IncomeSource { id: string; name: string; order: number; archived: boolean }
export interface Bill { id: string; name: string; amount: number; dayOfMonth: number; envelopeId?: string; active: boolean }
export interface Debt extends Omit<DebtDoc, "openingRemaining" | "openingPaidInstallments"> { id: string; remaining: number; paidInstallments: number }

function parseRecurring(v: unknown): Recurring | undefined {
  const r = v as Record<string, unknown> | undefined;
  if (!r || typeof r.day !== "number" || typeof r.amount !== "number" || r.day < 1) return undefined;
  return { day: r.day, amount: r.amount, since: s(r.since) || undefined, lastPosted: s(r.lastPosted) || undefined, memberId: s(r.memberId) || undefined };
}

const parse = {
  group: (id: string, d: Raw): Group => ({ id, name: s(d.name), color: s(d.color, "#bdbdbd"), icon: s(d.icon, "category"),
    kind: (s(d.kind, "spend") as GroupKind), order: n(d.order), archived: d.archived === true }),
  envelope: (id: string, d: Raw): Envelope => ({ id, groupId: s(d.groupId), name: s(d.name), order: n(d.order), archived: d.archived === true,
    target: optN(d.target), targetDate: d.targetDate ? date(d.targetDate) : undefined, includeInTotal: d.includeInTotal !== false, balance: optN(d.balance),
    recurring: parseRecurring(d.recurring) }),
  period: (id: string, d: Raw): Period => ({ id, status: s(d.status, "active"), leftoverFromPrior: n(d.leftoverFromPrior),
    plan: (d.plan as Period["plan"]) ?? {}, summary: d.summary as PeriodSummary | undefined,
    imported: s(d.imported) || undefined, incomeTracked: d.incomeTracked === false ? false : undefined }),
  source: (id: string, d: Raw): IncomeSource => ({ id, name: s(d.name), order: n(d.order), archived: d.archived === true }),
  bill: (id: string, d: Raw): Bill => ({ id, name: s(d.name), amount: n(d.amount), dayOfMonth: n(d.dayOfMonth, 1), envelopeId: s(d.envelopeId) || undefined, active: d.active !== false }),
  debt: (id: string, d: Raw): Debt => ({ id, name: s(d.name), kind: s(d.kind) === "installment" ? "installment" : "balance", original: n(d.original),
    monthlyPayment: optN(d.monthlyPayment), totalInstallments: optN(d.totalInstallments), dueDay: optN(d.dueDay), interestRate: optN(d.interestRate),
    note: s(d.note) || undefined, status: (s(d.status, "active") as Debt["status"]), order: n(d.order),
    remaining: n(d.remaining, n(d.openingRemaining)), paidInstallments: n(d.paidInstallments, n(d.openingPaidInstallments)) }),
};

function parseTx(id: string, d: Raw, pending: boolean): Tx {
  return { id, type: s(d.type) as TxType, amount: n(d.amount), date: date(d.date), monthId: s(d.monthId),
    envelopeId: s(d.envelopeId) || undefined, sourceId: s(d.sourceId) || undefined, debtId: s(d.debtId) || undefined,
    reducesBalance: d.reducesBalance as boolean | undefined, memberId: s(d.memberId, "shared"), note: s(d.note) || undefined,
    tags: Array.isArray(d.tags) ? d.tags.filter((t): t is string => typeof t === "string") : [], createdBy: s(d.createdBy) || undefined,
    linkedTx: s(d.linkedTx) || undefined, pending };
}

interface Live<T> { data: T; loading: boolean; error?: Error }

function useLiveQuery<T>(path: string | null, constraints: QueryConstraint[], key: string, map: (id: string, d: Raw, pending: boolean) => T): Live<T[]> {
  const [st, set] = useState<Live<T[]>>({ data: [], loading: !!path });
  useEffect(() => {
    if (!path) { set({ data: [], loading: false }); return; }
    set((x) => ({ ...x, loading: true }));
    return onSnapshot(query(collection(db, path), ...constraints), { includeMetadataChanges: true },
      (snap) => set({ data: snap.docs.map((d) => map(d.id, d.data(), d.metadata.hasPendingWrites)), loading: false }),
      (error) => set({ data: [], loading: false, error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key]);
  return st;
}

const hp = (hid: string | null, col: string) => (hid ? `households/${hid}/${col}` : null);
const byOrder = <T extends { order: number }>(xs: T[]) => [...xs].sort((a, b) => a.order - b.order);

export function useCatalog(hid: string | null) {
  if (DEMO) return { loading: false, error: undefined, groups: demo.demoGroups, envelopes: demo.demoEnvelopes, sources: demo.demoSources, bills: demo.demoBills, debts: demo.demoDebts };
  return useCatalogLive(hid);
}

function useCatalogLive(hid: string | null) {
  const groups = useLiveQuery(hp(hid, "groups"), [], "", parse.group);
  const envelopes = useLiveQuery(hp(hid, "envelopes"), [], "", parse.envelope);
  const sources = useLiveQuery(hp(hid, "incomeSources"), [], "", parse.source);
  const bills = useLiveQuery(hp(hid, "bills"), [], "", parse.bill);
  const debts = useLiveQuery(hp(hid, "debts"), [], "", parse.debt);
  return useMemo(() => ({
    loading: groups.loading || envelopes.loading || sources.loading || bills.loading || debts.loading,
    error: groups.error ?? envelopes.error,
    groups: byOrder(groups.data), envelopes: byOrder(envelopes.data), sources: byOrder(sources.data),
    bills: bills.data.filter((b) => b.active), debts: byOrder(debts.data),
  }), [groups, envelopes, sources, bills, debts]);
}

export function useMonthTx(hid: string | null, monthId: string): Live<Tx[]> {
  if (DEMO) return { data: demo.demoTx.filter((t) => t.monthId === monthId), loading: false };
  return useLiveQuery(hp(hid, "transactions"), [where("monthId", "==", monthId)], monthId, parseTx);
}

/** Search across months: by tag server-side, otherwise the latest N, filtered client-side. */
export function useTxSearch(hid: string | null, tag: string | null, max = 20000): Live<Tx[]> {
  if (DEMO) return { data: demo.demoTx.filter((t) => !tag || t.tags.includes(tag)), loading: false };
  return useTxSearchLive(hid, tag, max);
}

function useTxSearchLive(hid: string | null, tag: string | null, max: number) {
  const c = tag ? [where("tags", "array-contains", tag), orderBy("date", "desc"), limit(max)] : [orderBy("date", "desc"), limit(max)];
  return useLiveQuery(hp(hid, "transactions"), c, `${tag ?? ""}|${max}`, parseTx);
}

export function usePeriod(hid: string | null, monthId: string): Live<Period | null> {
  if (DEMO) return { data: monthId === demo.demoPeriod.id ? demo.demoPeriod : null, loading: false };
  return usePeriodLive(hid, monthId);
}

function usePeriodLive(hid: string | null, monthId: string): Live<Period | null> {
  const [st, set] = useState<Live<Period | null>>({ data: null, loading: !!hid });
  useEffect(() => {
    if (!hid) return;
    set((x) => ({ ...x, loading: true }));
    return onSnapshot(doc(db, `households/${hid}/periods/${monthId}`),
      (d) => set({ data: d.exists() ? parse.period(d.id, d.data()) : null, loading: false }),
      (error) => set({ data: null, loading: false, error }));
  }, [hid, monthId]);
  return st;
}

export interface NewTx {
  type: TxType; amount: number; date: Date; envelopeId?: string; sourceId?: string; debtId?: string;
  memberId: string; note?: string;
}

function txData(uid: string, t: NewTx): Raw {
  const data: Raw = {
    type: t.type, amount: Math.round(t.amount), date: Timestamp.fromDate(t.date), monthId: monthOf(t.date),
    memberId: t.memberId, tags: tagsFromNote(t.note), createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  if (t.envelopeId) data.envelopeId = t.envelopeId;
  if (t.sourceId) data.sourceId = t.sourceId;
  if (t.debtId) { data.debtId = t.debtId; data.reducesBalance = true; }
  if (t.note?.trim()) data.note = t.note.trim();
  return data;
}

/** Withdrawal from a pot credited as this month's income: two entries saved together and linked. */
export async function addWithdrawalToIncome(hid: string, uid: string, w: NewTx, income: NewTx) {
  if (DEMO) {
    const a = `new${Date.now()}`, b = `${a}i`;
    demo.demoTx.unshift({ id: a, ...w, monthId: monthOf(w.date), tags: [], pending: true, linkedTx: b },
      { id: b, ...income, monthId: monthOf(income.date), tags: [], pending: true, linkedTx: a });
    return;
  }
  const { writeBatch } = await import("firebase/firestore");
  const col = collection(db, `households/${hid}/transactions`);
  const wRef = doc(col), iRef = doc(col);
  const batch = writeBatch(db);
  batch.set(wRef, { ...txData(uid, w), linkedTx: iRef.id });
  batch.set(iRef, { ...txData(uid, income), linkedTx: wRef.id });
  return reportWriteErrors(batch.commit());
}

const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/**
 * Writes are fire-and-forget: Firestore applies them to the local cache at once
 * (works offline) and syncs later, so the UI never waits for the network.
 */
/** Fire-and-forget writes still report failures (e.g. permission denied) to the shell. */
export function reportWriteErrors<T>(p: Promise<T>): Promise<T> {
  p.catch((e) => window.dispatchEvent(new CustomEvent("sm:write-error", { detail: String((e as Error)?.message ?? e) })));
  return p;
}

export function addTx(hid: string, uid: string, t: NewTx) {
  if (DEMO) { demo.demoTx.unshift({ id: `new${Date.now()}`, ...t, monthId: monthOf(t.date), tags: tagsFromNote(t.note), pending: true }); return Promise.resolve(); }
  const data: Raw = {
    type: t.type, amount: Math.round(t.amount), date: Timestamp.fromDate(t.date), monthId: monthOf(t.date),
    memberId: t.memberId, tags: tagsFromNote(t.note), createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  if (t.envelopeId) data.envelopeId = t.envelopeId;
  if (t.sourceId) data.sourceId = t.sourceId;
  if (t.debtId) { data.debtId = t.debtId; data.reducesBalance = true; }
  if (t.note?.trim()) data.note = t.note.trim();
  return reportWriteErrors(addDoc(collection(db, `households/${hid}/transactions`), data));
}

export function deleteTx(hid: string, id: string) {
  if (DEMO) { const k = demo.demoTx.findIndex((t) => t.id === id); if (k >= 0) demo.demoTx.splice(k, 1); return Promise.resolve(); }
  return reportWriteErrors(deleteDoc(doc(db, `households/${hid}/transactions/${id}`)));
}

export function updateTxNote(hid: string, id: string, note: string) {
  return updateDoc(doc(db, `households/${hid}/transactions/${id}`), { note, tags: tagsFromNote(note), updatedAt: serverTimestamp() });
}

/** All periods (months) of the household, newest first — for statistics and plan copy. */
export function usePeriods(hid: string | null): Live<Period[]> {
  if (DEMO) return { data: [demo.demoPeriod, ...demo.demoHistory], loading: false };
  return usePeriodsLive(hid);
}
function usePeriodsLive(hid: string | null) {
  const r = useLiveQuery(hp(hid, "periods"), [], "", (id, d) => parse.period(id, d));
  return useMemo(() => ({ ...r, data: [...r.data].sort((a, b) => b.id.localeCompare(a.id)) }), [r]);
}

const demoNoop = () => Promise.resolve();

export function createPeriod(hid: string, monthId: string, plan: Record<string, PlanLine>) {
  if (DEMO) { demo.demoPeriod.id = monthId; demo.demoPeriod.plan = { ...plan }; return demoNoop(); }
  return setDoc(doc(db, `households/${hid}/periods/${monthId}`), { status: "active", leftoverFromPrior: 0, plan, createdAt: serverTimestamp() });
}

/** amount in agorot; 0 removes the line. */
export function setPlanAmount(hid: string, monthId: string, envelopeId: string, amount: number) {
  if (DEMO) { if (amount) demo.demoPeriod.plan[envelopeId] = { amount }; else delete demo.demoPeriod.plan[envelopeId]; return demoNoop(); }
  return reportWriteErrors(updateDoc(doc(db, `households/${hid}/periods/${monthId}`),
    amount > 0 ? { [`plan.${envelopeId}.amount`]: Math.round(amount) } : { [`plan.${envelopeId}`]: deleteField() }));
}

export function addEnvelope(hid: string, groupId: string, name: string, order: number) {
  const data = { groupId, name: name.trim(), order, archived: false, includeInTotal: true, openingBalance: 0 };
  if (DEMO) { demo.demoEnvelopes.push({ id: `env${Date.now()}`, ...data }); return demoNoop(); }
  return addDoc(collection(db, `households/${hid}/envelopes`), data);
}

export function addGroup(hid: string, name: string, kind: GroupKind, color: string, order: number) {
  const data = { name: name.trim(), kind, color, icon: "category", order, archived: false };
  if (DEMO) { demo.demoGroups.push({ id: `grp${Date.now()}`, ...data }); return demoNoop(); }
  return addDoc(collection(db, `households/${hid}/groups`), data);
}

export function setEnvelopeArchived(hid: string, id: string, archived: boolean) {
  if (DEMO) { const e = demo.demoEnvelopes.find((x) => x.id === id); if (e) e.archived = archived; return demoNoop(); }
  return updateDoc(doc(db, `households/${hid}/envelopes/${id}`), { archived });
}

export function setEnvelopeTarget(hid: string, id: string, target: number | null, targetDate: Date | null) {
  if (DEMO) { const e = demo.demoEnvelopes.find((x) => x.id === id); if (e) { e.target = target ?? undefined; e.targetDate = targetDate ?? undefined; } return demoNoop(); }
  return updateDoc(doc(db, `households/${hid}/envelopes/${id}`), {
    target: target ?? deleteField(), targetDate: targetDate ? Timestamp.fromDate(targetDate) : deleteField(),
  });
}

export function useTx(hid: string | null, id: string | null): Live<Tx | null> {
  if (DEMO) return { data: demo.demoTx.find((t) => t.id === id) ?? null, loading: false };
  return useTxLive(hid, id);
}
function useTxLive(hid: string | null, id: string | null): Live<Tx | null> {
  const [st, set] = useState<Live<Tx | null>>({ data: null, loading: !!(hid && id) });
  useEffect(() => {
    if (!hid || !id) { set({ data: null, loading: false }); return; }
    return onSnapshot(doc(db, `households/${hid}/transactions/${id}`),
      (d) => set({ data: d.exists() ? parseTx(d.id, d.data(), d.metadata.hasPendingWrites) : null, loading: false }),
      (error) => set({ data: null, loading: false, error }));
  }, [hid, id]);
  return st;
}

/** Full replace of the editable fields; links that no longer apply are removed. */
/** Keep the other half of a linked pair in step: same amount and date. */
export function updateLinkedAmount(hid: string, id: string, amount: number, date: Date) {
  if (DEMO) { const x = demo.demoTx.find((y) => y.id === id); if (x) { x.amount = amount; x.date = date; x.monthId = monthOf(date); } return Promise.resolve(); }
  return reportWriteErrors(updateDoc(doc(db, `households/${hid}/transactions/${id}`),
    { amount: Math.round(amount), date: Timestamp.fromDate(date), monthId: monthOf(date), updatedAt: serverTimestamp() }));
}

export function updateTx(hid: string, id: string, t: NewTx) {
  const data: Raw = {
    type: t.type, amount: Math.round(t.amount), date: Timestamp.fromDate(t.date), monthId: monthOf(t.date),
    memberId: t.memberId, tags: tagsFromNote(t.note), note: t.note?.trim() ? t.note.trim() : deleteField(),
    envelopeId: t.envelopeId ?? deleteField(), sourceId: t.sourceId ?? deleteField(), updatedAt: serverTimestamp(),
  };
  if (t.debtId) data.debtId = t.debtId;
  if (DEMO) {
    const x = demo.demoTx.find((d) => d.id === id);
    if (x) Object.assign(x, { ...t, monthId: monthOf(t.date), tags: tagsFromNote(t.note) });
    return Promise.resolve();
  }
  return reportWriteErrors(updateDoc(doc(db, `households/${hid}/transactions/${id}`), data));
}

// ---------- catalog management ----------
type Patch = Record<string, unknown>;
function demoPatch<T extends { id: string }>(list: T[], id: string, patch: Patch) {
  const x = list.find((y) => y.id === id);
  if (x) Object.assign(x, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
  return Promise.resolve();
}
const clean = (p: Patch) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? deleteField() : v]));

export function updateGroup(hid: string, id: string, patch: Partial<Pick<Group, "name" | "color" | "archived" | "order" | "kind">>) {
  if (DEMO) return demoPatch(demo.demoGroups, id, patch);
  return updateDoc(doc(db, `households/${hid}/groups/${id}`), clean(patch));
}
export function updateEnvelope(hid: string, id: string, patch: Partial<Pick<Envelope, "name" | "archived" | "order" | "groupId" | "includeInTotal">>) {
  if (DEMO) return demoPatch(demo.demoEnvelopes, id, patch);
  return updateDoc(doc(db, `households/${hid}/envelopes/${id}`), clean(patch));
}

/**
 * Turn a subcategory's monthly payment on/off. Starts this month if its day hasn't passed yet,
 * otherwise next month (this month's payment was most likely made already).
 */
export function setEnvelopeRecurring(hid: string, env: Envelope, r: { day: number; amount: number; memberId?: string } | null, now = new Date()) {
  const ref = doc(db, `households/${hid}/envelopes/${env.id}`);
  if (!r) {
    if (DEMO) { delete env.recurring; return Promise.resolve(); }
    return reportWriteErrors(updateDoc(ref, { recurring: deleteField() }));
  }
  const day = Math.min(31, Math.max(1, Math.round(r.day)));
  const next = now.getDate() <= day ? now : new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const since = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  // Field paths keep the server's lastPosted; `since` is set only when the payment is first turned on.
  const patch: Record<string, unknown> = { "recurring.day": day, "recurring.amount": Math.round(r.amount), "recurring.memberId": r.memberId ?? deleteField() };
  if (!env.recurring) patch["recurring.since"] = since;
  if (DEMO) { const x = demo.demoEnvelopes.find((y) => y.id === env.id); if (x) x.recurring = { ...x.recurring, day, amount: Math.round(r.amount), since: x.recurring?.since ?? since, memberId: r.memberId }; return Promise.resolve(); }
  return reportWriteErrors(updateDoc(ref, patch));
}

export type BillInput = Omit<Bill, "id">;
export function saveBill(hid: string, id: string | null, b: BillInput) {
  const data = { name: b.name.trim(), amount: Math.round(b.amount), dayOfMonth: b.dayOfMonth, active: b.active, envelopeId: b.envelopeId };
  if (DEMO) { if (id) return demoPatch(demo.demoBills, id, data); demo.demoBills.push({ id: `b${Date.now()}`, ...data }); return Promise.resolve(); }
  if (id) return updateDoc(doc(db, `households/${hid}/bills/${id}`), clean(data));
  return addDoc(collection(db, `households/${hid}/bills`), Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
}
export function removeBill(hid: string, id: string) {
  if (DEMO) { const k = demo.demoBills.findIndex((b) => b.id === id); if (k >= 0) demo.demoBills.splice(k, 1); return Promise.resolve(); }
  return deleteDoc(doc(db, `households/${hid}/bills/${id}`));
}

export interface DebtInput {
  name: string; kind: "installment" | "balance"; original: number; remainingNow: number; monthlyPayment?: number;
  totalInstallments?: number; paidNow?: number; dueDay?: number; note?: string; status: Debt["status"];
}
/**
 * The person types today's remaining balance and paid count; we store opening values
 * so that replaying the payments already logged lands exactly there.
 */
export function saveDebt(hid: string, id: string | null, d: DebtInput, logged: { sum: number; count: number }, order: number) {
  const data: Patch = {
    name: d.name.trim(), kind: d.kind, original: Math.round(d.original), status: d.status, order,
    openingRemaining: Math.round(d.remainingNow) + logged.sum,
    openingPaidInstallments: d.kind === "installment" ? Math.max(0, (d.paidNow ?? 0) - logged.count) : 0,
    monthlyPayment: d.monthlyPayment, totalInstallments: d.totalInstallments, dueDay: d.dueDay, note: d.note?.trim() || undefined,
  };
  if (DEMO) {
    const view = { ...data, remaining: Math.round(d.remainingNow), paidInstallments: d.paidNow ?? 0 } as Patch;
    if (id) return demoPatch(demo.demoDebts, id, view);
    demo.demoDebts.push({ id: `d${Date.now()}`, ...(view as unknown as Omit<Debt, "id">) });
    return Promise.resolve();
  }
  if (id) return updateDoc(doc(db, `households/${hid}/debts/${id}`), clean(data));
  return addDoc(collection(db, `households/${hid}/debts`), Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
}

export function saveSource(hid: string, id: string | null, name: string, order: number, archived = false) {
  const data = { name: name.trim(), order, archived };
  if (DEMO) { if (id) return demoPatch(demo.demoSources, id, data); const nid = `s${Date.now()}`; demo.demoSources.push({ id: nid, ...data }); return Promise.resolve({ id: nid }); }
  if (id) return updateDoc(doc(db, `households/${hid}/incomeSources/${id}`), data);
  return addDoc(collection(db, `households/${hid}/incomeSources`), data);
}

/** Every transaction of the household (for CSV export and debt history). */
export async function fetchAllTx(hid: string): Promise<Tx[]> {
  if (DEMO) return demo.demoTx;
  const { getDocs } = await import("firebase/firestore");
  const snap = await getDocs(query(collection(db, `households/${hid}/transactions`), orderBy("date", "desc")));
  return snap.docs.map((d) => parseTx(d.id, d.data(), false));
}

export function useDebtPayments(hid: string | null, debtId: string | null): Live<Tx[]> {
  if (DEMO) return { data: demo.demoTx.filter((t) => t.debtId === debtId), loading: false };
  return useLiveQuery(debtId ? hp(hid, "transactions") : null, debtId ? [where("debtId", "==", debtId)] : [], debtId ?? "", parseTx);
}

/** Deletes the debt; its logged payments stay in history (they still count in the months they were paid). */
export function removeDebt(hid: string, id: string) {
  if (DEMO) { const k = demo.demoDebts.findIndex((d) => d.id === id); if (k >= 0) demo.demoDebts.splice(k, 1); return Promise.resolve(); }
  return deleteDoc(doc(db, `households/${hid}/debts/${id}`));
}

/**
 * Merge a duplicate subcategory into another: its transactions and plan lines move
 * to `toId`, then the duplicate is deleted. Returns how many transactions moved.
 */
export async function mergeEnvelope(hid: string, fromId: string, toId: string): Promise<number> {
  if (DEMO) {
    let n = 0;
    for (const t of demo.demoTx) if (t.envelopeId === fromId) { t.envelopeId = toId; n++; }
    const p = demo.demoPeriod.plan;
    if (p[fromId]) { p[toId] = { amount: (p[toId]?.amount ?? 0) + p[fromId]!.amount }; delete p[fromId]; }
    const k = demo.demoEnvelopes.findIndex((e) => e.id === fromId); if (k >= 0) demo.demoEnvelopes.splice(k, 1);
    return n;
  }
  const { getDocs, writeBatch } = await import("firebase/firestore");
  const txs = await getDocs(query(collection(db, `households/${hid}/transactions`), where("envelopeId", "==", fromId)));
  const periods = await getDocs(collection(db, `households/${hid}/periods`));
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const d of txs.docs) ops.push((b) => b.update(d.ref, { envelopeId: toId, updatedAt: serverTimestamp() }));
  for (const d of periods.docs) {
    const plan = (d.get("plan") ?? {}) as Record<string, PlanLine>;
    const from = plan[fromId];
    if (!from) continue;
    const merged = (plan[toId]?.amount ?? 0) + (from.amount ?? 0);
    ops.push((b) => b.update(d.ref, { [`plan.${toId}.amount`]: merged, [`plan.${fromId}`]: deleteField() }));
  }
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
  await deleteDoc(doc(db, `households/${hid}/envelopes/${fromId}`));
  return txs.size;
}

/** Delete a subcategory: removed outright when it has no history, otherwise archived (hidden). */
export async function deleteEnvelope(hid: string, id: string): Promise<"deleted" | "archived"> {
  if (DEMO) {
    const used = demo.demoTx.some((t) => t.envelopeId === id);
    if (used) { const e = demo.demoEnvelopes.find((x) => x.id === id); if (e) e.archived = true; return "archived"; }
    const k = demo.demoEnvelopes.findIndex((e) => e.id === id); if (k >= 0) demo.demoEnvelopes.splice(k, 1);
    return "deleted";
  }
  const { getDocs } = await import("firebase/firestore");
  const used = await getDocs(query(collection(db, `households/${hid}/transactions`), where("envelopeId", "==", id), limit(1)));
  if (!used.empty) { await updateDoc(doc(db, `households/${hid}/envelopes/${id}`), { archived: true }); return "archived"; }
  await deleteDoc(doc(db, `households/${hid}/envelopes/${id}`));
  return "deleted";
}

/** Hide or restore a category together with its subcategories, so lists and totals agree. */
export async function setGroupArchived(hid: string, id: string, archived: boolean) {
  if (DEMO) {
    const g = demo.demoGroups.find((x) => x.id === id); if (g) g.archived = archived;
    for (const e of demo.demoEnvelopes) if (e.groupId === id) e.archived = archived;
    return;
  }
  const { getDocs, writeBatch } = await import("firebase/firestore");
  const envs = await getDocs(query(collection(db, `households/${hid}/envelopes`), where("groupId", "==", id)));
  const b = writeBatch(db);
  b.update(doc(db, `households/${hid}/groups/${id}`), { archived });
  envs.docs.forEach((d) => b.update(d.ref, { archived }));
  return reportWriteErrors(b.commit());
}

export function updateGroupLook(hid: string, id: string, patch: { name?: string; icon?: string; color?: string; archived?: boolean }) {
  if (DEMO) { const g = demo.demoGroups.find((x) => x.id === id); if (g) Object.assign(g, patch); return Promise.resolve(); }
  return updateDoc(doc(db, `households/${hid}/groups/${id}`), patch);
}

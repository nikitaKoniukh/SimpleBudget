import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import {
  removeBill, removeDebt, saveBill, saveDebt, saveSource, updateEnvelope, updateGroup, useCatalog, useDebtPayments,
  type Bill, type Debt, type DebtInput, type Envelope, type Group,
} from "../v2/client";
import { ils, parseAmount } from "../lib/money";
import { intlLocale } from "../i18n";
import { Icon } from "../components/Icon";

const PALETTE = ["#a5d6a7", "#81c784", "#4db6ac", "#80cbc4", "#90caf9", "#9fa8da", "#ce93d8", "#f48fb1", "#e57373", "#ffb74d", "#ffcc80", "#fff176", "#bcaaa4", "#b0bec5"];
const inputCls = "h-11 w-full rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-[1.5px] focus:border-primary";
const btn = (primary = false) => `h-11 rounded-[12px] px-4 text-sm font-semibold ${primary ? "bg-primary text-on-primary" : "bg-mint text-ink"}`;
const toText = (a?: number) => (a ? String(a / 100).replace(".", ",") : "");

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <header className="flex items-center gap-1.5">
        <Link to={{ pathname: (window.history.state?.usr as { from?: string } | null)?.from ?? "/settings", search }} aria-label={t("mng.back")}
          className="grid size-11 place-items-center rounded-full bg-white/60 text-ink"><Icon name="back" size={20} stroke={2} className="rtl:rotate-180" /></Link>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      </header>
      {children}
    </div>
  );
}

// ---------- categories ----------
function Categories({ hid }: { hid: string }) {
  const { t } = useTranslation();
  const cat = useCatalog(hid);
  const [edit, setEdit] = useState<{ kind: "g" | "e"; id: string; name: string; color?: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const saveEdit = () => {
    if (!edit || !edit.name.trim()) return;
    if (edit.kind === "g") void updateGroup(hid, edit.id, { name: edit.name.trim(), color: edit.color });
    else void updateEnvelope(hid, edit.id, { name: edit.name.trim() });
    setEdit(null);
  };
  const editor = (
    <div className="flex flex-col gap-2 py-2">
      <input autoFocus value={edit?.name ?? ""} onChange={(e) => setEdit((x) => x && { ...x, name: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") setEdit(null); }}
        aria-label={t("mng.name")} className={inputCls} />
      {edit?.kind === "g" && (
        <div role="radiogroup" aria-label={t("mng.color")} className="flex flex-wrap gap-1.5">
          {PALETTE.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={edit.color === c} aria-label={c} onClick={() => setEdit({ ...edit, color: c })}
              className={`size-8 rounded-full ${edit.color === c ? "ring-2 ring-primary ring-offset-2" : ""}`} style={{ background: c }} />
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={saveEdit} className={btn(true)}>{t("mng.save")}</button>
        <button type="button" onClick={() => setEdit(null)} className={btn()}>{t("mng.cancel")}</button>
      </div>
    </div>
  );

  const groups = cat.groups.filter((g) => showArchived || !g.archived);
  const envsOf = (g: Group): Envelope[] => cat.envelopes.filter((e) => e.groupId === g.id && (showArchived || !e.archived));

  return (
    <Shell title={t("mng.categories")}>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 accent-[#3d7a5f]" />
        {t("mng.showArchived")}
      </label>
      {groups.map((g) => (
        <section key={g.id} className={`panel px-3.5 py-1 ${g.archived ? "opacity-60" : ""}`}>
          {edit?.kind === "g" && edit.id === g.id ? editor : (
            <div className="flex items-center gap-2.5 py-2.5">
              <span className="size-7 shrink-0 rounded-full" style={{ background: g.color }} />
              <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold">{g.name}</h2>
              <button type="button" onClick={() => setEdit({ kind: "g", id: g.id, name: g.name, color: g.color })} className="h-9 px-2 text-[13px] font-semibold text-primary">{t("mng.edit")}</button>
              <button type="button" onClick={() => void updateGroup(hid, g.id, { archived: !g.archived })} className="h-9 px-2 text-[13px] font-semibold text-muted">
                {g.archived ? t("mng.restore") : t("mng.archive")}
              </button>
            </div>
          )}
          {envsOf(g).map((e) => (
            <div key={e.id} className={`border-t border-ink/5 ps-[38px] ${e.archived ? "opacity-60" : ""}`}>
              {edit?.kind === "e" && edit.id === e.id ? editor : (
                <div className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm">{e.name}</span>
                  {g.kind === "savings" && (
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input type="checkbox" checked={e.includeInTotal} onChange={(ev) => void updateEnvelope(hid, e.id, { includeInTotal: ev.target.checked })}
                        className="size-4 accent-[#3d7a5f]" aria-label={t("mng.inTotal")} />
                      Σ
                    </label>
                  )}
                  <button type="button" onClick={() => setEdit({ kind: "e", id: e.id, name: e.name })} className="h-9 px-2 text-[13px] font-semibold text-primary">{t("mng.edit")}</button>
                  <button type="button" onClick={() => void updateEnvelope(hid, e.id, { archived: !e.archived })} className="h-9 px-2 text-[13px] font-semibold text-muted">
                    {e.archived ? t("mng.restore") : t("mng.archive")}
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
    </Shell>
  );
}

// ---------- bills ----------
function Bills({ hid }: { hid: string }) {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const cat = useCatalog(hid);
  const [form, setForm] = useState<{ id: string | null; name: string; amount: string; day: string; envelopeId: string; active: boolean } | null>(null);
  const [armed, setArmed] = useState(false);
  const all: Bill[] = cat.bills; // active only from the catalog hook
  const [params, setParams] = useSearchParams();
  // Opened from Savings & debts with ?id=… or ?new=1: open that form once the list is loaded.
  useEffect(() => {
    const id = params.get("id"), isNew = params.get("new");
    if (!id && !isNew) return;
    const b = all.find((x) => x.id === id);
    if (isNew || b) { open(b); params.delete("id"); params.delete("new"); setParams(params, { replace: true, state: window.history.state?.usr }); }
  }, [all, params]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (b?: Bill) => { setArmed(false); setForm(b
    ? { id: b.id, name: b.name, amount: toText(b.amount), day: String(b.dayOfMonth), envelopeId: b.envelopeId ?? "", active: b.active }
    : { id: null, name: "", amount: "", day: "1", envelopeId: "", active: true }); };
  const submit = () => {
    if (!form) return;
    const amount = parseAmount(form.amount);
    const day = Math.min(31, Math.max(1, Number(form.day) || 1));
    if (!form.name.trim() || !amount) return;
    void saveBill(hid, form.id, { name: form.name, amount, dayOfMonth: day, envelopeId: form.envelopeId || undefined, active: form.active });
    setForm(null);
  };
  const spendEnvs = cat.envelopes.filter((e) => !e.archived && cat.groups.find((g) => g.id === e.groupId)?.kind !== "savings");

  return (
    <Shell title={t("mng.bills")}>
      <section className="panel px-3.5 py-1">
        {[...all].sort((a, b) => a.dayOfMonth - b.dayOfMonth).map((b, i) => (
          <button key={b.id} type="button" onClick={() => open(b)}
            className={`flex w-full items-center justify-between gap-3 py-3 text-start text-sm ${i < all.length - 1 ? "border-b border-ink/5" : ""}`}>
            <span className="min-w-0 truncate">{b.name}</span>
            <span className="flex shrink-0 gap-3"><span className="text-xs text-muted">{t("pots.day", { day: b.dayOfMonth })}</span><b className="num font-semibold">{ils(b.amount, loc)}</b></span>
          </button>
        ))}
        <button type="button" onClick={() => open()} className="h-11 text-sm font-semibold text-primary">+ {t("mng.newBill")}</button>
      </section>
      {form && (
        <section className="panel flex flex-col gap-3 p-4">
          <Field label={t("mng.name")}><input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("mng.amount")}><input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${inputCls} num`} /></Field>
            <Field label={t("mng.day")}><input inputMode="numeric" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value.replace(/\D/g, "") })} className={`${inputCls} num`} /></Field>
          </div>
          <Field label={t("mng.category")}>
            <select value={form.envelopeId} onChange={(e) => setForm({ ...form, envelopeId: e.target.value })} className={inputCls}>
              <option value="">{t("mng.none")}</option>
              {spendEnvs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={submit} className={btn(true)}>{t("mng.save")}</button>
            <button type="button" onClick={() => setForm(null)} className={btn()}>{t("mng.cancel")}</button>
            {form.id && (armed
              ? <button type="button" onClick={() => { void removeBill(hid, form.id!); setForm(null); }} className="h-11 rounded-[12px] bg-over px-4 text-sm font-semibold text-white">{t("mng.delete")} ✓</button>
              : <button type="button" onClick={() => setArmed(true)} className="h-11 rounded-[12px] bg-over/15 px-4 text-sm font-semibold text-over-text">{t("mng.delete")}</button>)}
          </div>
        </section>
      )}
    </Shell>
  );
}

// ---------- debts ----------
function DebtForm({ hid, debt, order, onDone }: { hid: string; debt: Debt | null; order: number; onDone: () => void }) {
  const { t } = useTranslation();
  const payments = useDebtPayments(hid, debt?.id ?? null);
  const [armed, setArmed] = useState(false);
  const [f, setF] = useState({
    name: debt?.name ?? "", kind: debt?.kind ?? "installment" as Debt["kind"], original: toText(debt?.original),
    remaining: toText(debt?.remaining), monthly: toText(debt?.monthlyPayment), total: debt?.totalInstallments ? String(debt.totalInstallments) : "",
    paid: debt ? String(debt.paidInstallments) : "0", due: debt?.dueDay ? String(debt.dueDay) : "", note: debt?.note ?? "", status: debt?.status ?? "active" as Debt["status"],
  });
  const submit = () => {
    const original = parseAmount(f.original), remaining = f.remaining.trim() === "0" ? 0 : parseAmount(f.remaining);
    if (!f.name.trim() || original === null || remaining === null) return;
    const reducing = payments.data.filter((p) => p.reducesBalance !== false);
    const input: DebtInput = {
      name: f.name, kind: f.kind, original, remainingNow: remaining, status: f.status,
      monthlyPayment: parseAmount(f.monthly) ?? undefined, totalInstallments: f.kind === "installment" && f.total ? Number(f.total) : undefined,
      paidNow: f.kind === "installment" ? Number(f.paid) || 0 : undefined, dueDay: f.due ? Math.min(31, Math.max(1, Number(f.due))) : undefined, note: f.note,
    };
    void saveDebt(hid, debt?.id ?? null, input, { sum: reducing.reduce((a, p) => a + p.amount, 0), count: reducing.length }, debt?.order ?? order);
    onDone();
  };
  const num = (k: keyof typeof f, label: string, decimal = true) => (
    <Field label={label}><input inputMode={decimal ? "decimal" : "numeric"} value={f[k] as string} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${inputCls} num`} /></Field>
  );
  return (
    <section className="panel flex flex-col gap-3 p-4">
      <Field label={t("mng.name")}><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
      <Field label={t("mng.kind")}>
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Debt["kind"] })} className={inputCls}>
          <option value="installment">{t("mng.installment")}</option>
          <option value="balance">{t("mng.balance")}</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {num("original", t("mng.original"))}
        {num("remaining", t("mng.remainingNow"))}
        {num("monthly", t("mng.monthly"))}
        {num("due", t("mng.day"), false)}
        {f.kind === "installment" && num("total", t("mng.total"), false)}
        {f.kind === "installment" && num("paid", t("mng.paidNow"), false)}
      </div>
      <Field label={t("mng.status")}>
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Debt["status"] })} className={inputCls}>
          {(["active", "paidOff", "archived"] as const).map((s) => <option key={s} value={s}>{t(`mng.st_${s}`)}</option>)}
        </select>
      </Field>
      <Field label={t("mng.note")}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} /></Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={submit} className={btn(true)}>{t("mng.save")}</button>
        <button type="button" onClick={onDone} className={btn()}>{t("mng.cancel")}</button>
        {debt && (armed
          ? <button type="button" onClick={() => { void removeDebt(hid, debt.id); onDone(); }} className="h-11 rounded-[12px] bg-over px-4 text-sm font-semibold text-white">{t("mng.delete")} ✓</button>
          : <button type="button" onClick={() => setArmed(true)} className="h-11 rounded-[12px] bg-over/15 px-4 text-sm font-semibold text-over-text">{t("mng.delete")}</button>)}
      </div>
      {armed && <p className="text-xs text-muted">{t("mng.deleteDebtHint")}</p>}
    </section>
  );
}

function Debts({ hid }: { hid: string }) {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const cat = useCatalog(hid);
  const [editing, setEditing] = useState<Debt | "new" | null>(null);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const id = params.get("id"), isNew = params.get("new");
    if (!id && !isNew) return;
    const d = cat.debts.find((x) => x.id === id);
    if (isNew || d) { setEditing(d ?? "new"); params.delete("id"); params.delete("new"); setParams(params, { replace: true, state: window.history.state?.usr }); }
  }, [cat.debts, params]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Shell title={t("mng.debts")}>
      <section className="panel px-3.5 py-1">
        {cat.debts.map((d, i) => (
          <button key={d.id} type="button" onClick={() => setEditing(d)}
            className={`flex w-full items-center justify-between gap-3 py-3 text-start text-sm ${i < cat.debts.length - 1 ? "border-b border-ink/5" : ""}`}>
            <span className="min-w-0"><span className="block truncate">{d.name}</span><span className="text-xs text-muted">{t(`mng.st_${d.status}`)}</span></span>
            <b className="num shrink-0 font-semibold">{ils(d.remaining, loc)}</b>
          </button>
        ))}
        <button type="button" onClick={() => setEditing("new")} className="h-11 text-sm font-semibold text-primary">+ {t("mng.newDebt")}</button>
      </section>
      {editing && <DebtForm key={editing === "new" ? "new" : editing.id} hid={hid} debt={editing === "new" ? null : editing} order={cat.debts.length} onDone={() => setEditing(null)} />}
    </Shell>
  );
}

// ---------- income sources ----------
function Sources({ hid }: { hid: string }) {
  const { t } = useTranslation();
  const cat = useCatalog(hid);
  const [edit, setEdit] = useState<{ id: string | null; name: string } | null>(null);
  const submit = () => {
    if (!edit?.name.trim()) return;
    const existing = cat.sources.find((s) => s.id === edit.id);
    void saveSource(hid, edit.id, edit.name, existing?.order ?? cat.sources.length, existing?.archived ?? false);
    setEdit(null);
  };
  return (
    <Shell title={t("mng.sources")}>
      <section className="panel px-3.5 py-1">
        {cat.sources.map((s, i) => (
          <div key={s.id} className={`flex items-center gap-2 py-2 ${i < cat.sources.length - 1 ? "border-b border-ink/5" : ""} ${s.archived ? "opacity-60" : ""}`}>
            {edit?.id === s.id ? (
              <input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={t("mng.name")}
                onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setEdit(null); }} onBlur={submit} className={inputCls} />
            ) : (
              <>
                <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
                <button type="button" onClick={() => setEdit({ id: s.id, name: s.name })} className="h-9 px-2 text-[13px] font-semibold text-primary">{t("mng.rename")}</button>
                <button type="button" onClick={() => void saveSource(hid, s.id, s.name, s.order, !s.archived)} className="h-9 px-2 text-[13px] font-semibold text-muted">
                  {s.archived ? t("mng.restore") : t("mng.archive")}
                </button>
              </>
            )}
          </div>
        ))}
        {edit?.id === null ? (
          <div className="py-2"><input autoFocus value={edit.name} placeholder={t("mng.newSource")} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={t("mng.newSource")}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setEdit(null); }} onBlur={submit} className={inputCls} /></div>
        ) : (
          <button type="button" onClick={() => setEdit({ id: null, name: "" })} className="h-11 text-sm font-semibold text-primary">+ {t("mng.newSource")}</button>
        )}
      </section>
    </Shell>
  );
}

export function Manage() {
  const { what } = useParams();
  const { household } = useSession();
  if (!household) return null;
  const hid = household.id;
  if (what === "categories") return <Categories hid={hid} />;
  if (what === "bills") return <Bills hid={hid} />;
  if (what === "debts") return <Debts hid={hid} />;
  if (what === "sources") return <Sources hid={hid} />;
  return null;
}

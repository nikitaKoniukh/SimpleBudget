import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DatePick, dayToDate, isoDay } from "../components/DatePick";
import { useSession } from "../data/session";
import { addEnvelope, addTx, addWithdrawalToIncome, saveSource, setEnvelopeTarget, updateEnvelope, useCatalog, useMonthTx, type Debt, type Envelope } from "../v2/client";
import { debtsPaid, recurringItems } from "../v2/view";
import { CategorySheet, type SheetTarget } from "../components/CategorySheet";
import { monthIdOf } from "../lib/month";
import { savingsPots } from "../v2/view";
import { CategoryIcon } from "../lib/categoryStyle";
import { ils, parseAmount } from "../lib/money";
import { intlLocale } from "../i18n";
import { SHARED } from "../v2/schema";
import { tintFor } from "../lib/categoryStyle";

function Ring({ value, color }: { value: number; color: string }) {
  const c = 2 * Math.PI * 23;
  return (
    <div className="relative size-14">
      <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r="23" fill="none" stroke="#e8f0eb" strokeWidth="6" />
        <circle cx="28" cy="28" r="23" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 28 28)" />
      </svg>
      <span className="num absolute inset-0 grid place-items-center text-xs font-bold">{Math.round(value * 100)}%</span>
    </div>
  );
}

function EditIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-muted">
      <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
    </svg>
  );
}

function monthsUntil(d: Date, now = new Date()) {
  return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
}

export function Pots() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { search } = useLocation();
  const { household, firebaseUser } = useSession();
  const hid = household?.id ?? null;
  const cat = useCatalog(hid);
  const [withdraw, setWithdraw] = useState<{ id: string; name: string } | null>(null);
  const [amount, setAmount] = useState("");
  const [armedDebt, setArmedDebtRaw] = useState<string | null>(null);
  const [payDay, setPayDay] = useState(isoDay(new Date()));
  const [wDay, setWDay] = useState(isoDay(new Date()));
  const setArmedDebt = (id: string | null) => { setPayDay(isoDay(new Date())); setArmedDebtRaw(id); };
  const [wError, setWError] = useState(false);
  const [toIncome, setToIncome] = useState(true);
  const [editPot, setEditPot] = useState<{ env: Envelope | null; name: string; target: string; date: string; inTotal: boolean } | null>(null);
  const savingsGroup = cat.groups.find((g) => g.kind === "savings" && !g.archived);
  const openEdit = (env: Envelope | null) => setEditPot(env
    ? { env, name: env.name, target: env.target ? String(env.target / 100) : "", inTotal: env.includeInTotal,
        date: env.targetDate ? `${env.targetDate.getFullYear()}-${String(env.targetDate.getMonth() + 1).padStart(2, "0")}` : "" }
    : { env: null, name: "", target: "", date: "", inTotal: true });
  const savePot = async () => {
    if (!editPot || !hid || !editPot.name.trim()) return;
    const target = parseAmount(editPot.target);
    const [y, mo] = editPot.date.split("-").map(Number);
    const date = y && mo ? new Date(y, mo, 0) : null; // end of the chosen month
    let id = editPot.env?.id;
    if (!id) {
      if (!savingsGroup) return;
      const ref = await addEnvelope(hid, savingsGroup.id, editPot.name, pots.length);
      id = ref && "id" in ref ? ref.id : undefined;
    } else {
      void updateEnvelope(hid, id, { name: editPot.name.trim(), includeInTotal: editPot.inTotal });
    }
    if (id) void setEnvelopeTarget(hid, id, target, date);
    setEditPot(null);
  };

  const pots = savingsPots(cat.groups, cat.envelopes);
  const debts = cat.debts.filter((d) => d.status !== "archived");
  const thisMonth = useMonthTx(hid, monthIdOf(new Date()));
  const paidNow = debtsPaid(thisMonth.data);
  const recurring = recurringItems(cat.envelopes, cat.groups, new Date());
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const potTotal = pots.filter((p) => p.env.includeInTotal).reduce((a, p) => a + p.balance, 0);
  const debtTotal = debts.reduce((a, d) => a + d.remaining, 0);
  const groupColor = new Map(cat.groups.map((g) => [g.id, g.color]));

  const payDebt = (d: Debt) => {
    if (!hid || !firebaseUser) return;
    void addTx(hid, firebaseUser.uid, { type: "loanPayment", amount: d.monthlyPayment ?? 0, date: dayToDate(payDay), debtId: d.id, memberId: SHARED });
  };
  const doWithdraw = () => {
    const a = parseAmount(amount);
    const bal = pots.find((p) => p.env.id === withdraw?.id)?.balance ?? 0;
    if (!a || a > bal) { setWError(true); return; }
    if (!withdraw || !hid || !firebaseUser) return;
    const now = dayToDate(wDay);
    const w = { type: "withdrawal" as const, amount: a, date: now, envelopeId: withdraw.id, memberId: firebaseUser.uid };
    if (!toIncome) void addTx(hid, firebaseUser.uid, w);
    else {
      // Same as the Flutter app: money taken from savings counts as this month's income.
      const names = ["из накоплений", "from savings", "מהחיסכון"];
      const existing = cat.sources.find((s) => names.includes(s.name.trim().toLowerCase()));
      // One linked pair, shown as a single line in Activity.
      const credit = (sourceId: string) => void addWithdrawalToIncome(hid, firebaseUser.uid, w, {
        type: "income", amount: a, date: now, sourceId, memberId: firebaseUser.uid, note: withdraw.name,
      });
      if (existing) credit(existing.id);
      else void saveSource(hid, null, t("pots.fromSavings"), cat.sources.length).then((ref) => { if (ref && "id" in ref) credit(ref.id); });
    }
    setWithdraw(null); setAmount(""); setWError(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-display text-[26px] font-semibold leading-[44px] tracking-tight">{t("pots.title")}</h1>

      <section className="grid grid-cols-2 gap-1.5">
        <div className="panel rounded-[14px] p-3"><div className="text-[11px] font-semibold text-muted">{t("pots.total")}</div><div className="num mt-0.5 text-lg font-bold">{ils(potTotal, loc)}</div></div>
        <div className="panel rounded-[14px] p-3"><div className="text-[11px] font-semibold text-muted">{t("pots.debts")}</div><div className="num mt-0.5 text-lg font-bold">{ils(-debtTotal, loc)}</div></div>
      </section>

      <div className="mx-0.5 mt-1 flex items-center justify-between">
        <h2 className="text-[15px] font-bold">{t("pots.total")}</h2>
        {savingsGroup && <button type="button" onClick={() => openEdit(null)} className="h-9 text-[13px] font-semibold text-primary">+ {t("pots.newPot")}</button>}
      </div>
      {pots.length === 0 ? <p className="panel p-4 text-muted">{t("pots.empty")}</p> : (
        <section className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          {pots.map(({ env, balance, progress }) => {
            const color = tintFor(groupColor.get(env.groupId) ?? "#d9a14a").solid;
            const need = env.target && env.targetDate && balance < env.target
              ? Math.ceil((env.target - balance) / monthsUntil(env.targetDate) / 100) * 100 : null;
            return (
              <div key={env.id} className="panel flex flex-col gap-2 p-3.5">
                {progress !== undefined ? <Ring value={progress} color={color} /> : <span className="size-3 rounded-full" style={{ background: color }} />}
                <button type="button" onClick={() => openEdit(env)} className="flex items-center gap-1 text-start text-sm font-semibold">
                  <span className="truncate">{env.name}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-muted"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /></svg>
                </button>
                <div className="num text-[13px] text-muted">{ils(balance, loc)}{env.target ? ` / ${ils(env.target, loc)}` : ""}</div>
                <div className="text-xs font-semibold text-primary-dark">
                  {progress !== undefined && progress >= 1 ? t("pots.reached")
                    : need && env.targetDate ? t("pots.perMonth", { date: env.targetDate.toLocaleDateString(loc, { month: "short", year: "numeric" }), amount: ils(need, loc) })
                    : !env.target ? <span className="font-normal text-muted">{t("pots.noTarget")}</span> : null}
                </div>
                <div className="mt-auto flex gap-1.5 pt-1">
                  <Link to={{ pathname: "/add", search: `?kind=deposit&env=${env.id}${search ? "&" + search.slice(1) : ""}` }}
                    className="grid h-9 flex-1 place-items-center rounded-[10px] bg-primary text-xs font-semibold text-on-primary no-underline">{t("pots.deposit")}</Link>
                  <button type="button" onClick={() => { setWDay(isoDay(new Date())); setWithdraw({ id: env.id, name: env.name }); }} disabled={balance <= 0}
                    className="h-9 flex-1 rounded-[10px] bg-mint text-xs font-semibold text-ink disabled:opacity-40">{t("pots.withdraw")}</button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {(
        <>
          <div className="mx-0.5 mt-1 flex items-center justify-between">
            <h2 className="text-[15px] font-bold">{t("pots.debts")}</h2>
            <Link to={{ pathname: "/settings/debts", search: "?new=1" }} state={{ from: "/pots" }} className="text-[13px] font-semibold text-primary no-underline">+ {t("mng.newDebt")}</Link>
          </div>
          <section className="panel px-3.5 py-1">
            {debts.length === 0 && <p className="py-3 text-sm text-muted">—</p>}
            {debts.map((d, i) => {
              const paidShare = d.kind === "installment" && d.totalInstallments ? d.paidInstallments / d.totalInstallments
                : d.original > 0 ? 1 - d.remaining / d.original : 0;
              return (
                <div key={d.id} className={`py-3 ${i < debts.length - 1 ? "border-b border-ink/5" : ""}`}>
                  <Link to={{ pathname: "/settings/debts", search: `?id=${d.id}` }} state={{ from: "/pots" }}
                    className="flex items-baseline justify-between gap-2 text-ink no-underline">
                    <span className="flex items-center gap-1 text-sm font-semibold">{d.name}<EditIcon /></span>
                    <span className="num text-sm font-bold">{ils(d.remaining, loc)}</span>
                  </Link>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-[3px] bg-[#f1e3e0]"><div className="h-full rounded-[3px] bg-[#e57373]" style={{ width: `${Math.min(1, paidShare) * 100}%` }} /></div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="num">
                      {[d.kind === "installment" && d.totalInstallments ? t("pots.payments", { paid: d.paidInstallments, total: d.totalInstallments }) : null,
                        d.monthlyPayment ? t("pots.monthly", { amount: ils(d.monthlyPayment, loc) }) : null,
                        d.dueDay ? t("pots.day", { day: d.dueDay }) : null].filter(Boolean).join(" · ")}
                    </span>
                    {d.status === "active" && d.monthlyPayment ? (
                      armedDebt === d.id ? (
                        <span className="flex gap-2">
                          <button type="button" onClick={() => setArmedDebt(null)} className="h-8 rounded-[10px] bg-mint px-3 text-xs font-semibold text-ink">{t("plan.cancel")}</button>
                          <button type="button" onClick={() => { payDebt(d); setArmedDebt(null); }} className="h-8 rounded-[10px] bg-primary px-3 text-xs font-semibold text-on-primary">
                            {t("pots.confirm")} · {ils(d.monthlyPayment, loc)}
                          </button>
                        </span>
                      ) : paidNow.has(d.id) ? (
                        <span className="flex items-center gap-2">
                          <span className="font-semibold text-primary">{t("pots.paidThisMonth")}</span>
                          <button type="button" onClick={() => setArmedDebt(d.id)} className="h-8 px-1 text-xs font-semibold text-muted underline">{t("pots.payExtra")}</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setArmedDebt(d.id)} className="h-8 rounded-[10px] bg-mint px-3 text-xs font-semibold text-ink">
                          {t("pots.pay")} · {ils(d.monthlyPayment, loc)}
                        </button>
                      )
                    ) : null}
                  </div>
                  {armedDebt === d.id && <div className="mt-2"><DatePick value={payDay} onChange={setPayDay} size="sm" /></div>}
                </div>
              );
            })}
          </section>
        </>
      )}

      <div className="mx-0.5 mt-1 flex items-center justify-between">
        <h2 className="text-[15px] font-bold">{t("pots.recurring")}</h2>
        <Link to={{ pathname: "/budget" }} className="text-[13px] font-semibold text-primary no-underline">{t("pots.recurringAdd")}</Link>
      </div>
      <section className="panel px-3.5 py-1">
        {recurring.length === 0 && cat.bills.length === 0 && <p className="py-3 text-sm text-muted">{t("pots.recurringEmpty")}</p>}
        {recurring.map((r, i) => (
          <button key={r.env.id} type="button" onClick={() => setSheet({ kind: "envelope", env: r.env })}
            className={`flex w-full items-center justify-between gap-3 py-2.5 text-start text-sm ${i < recurring.length - 1 || cat.bills.length ? "border-b border-ink/5" : ""}`}>
            <span className="flex min-w-0 items-center gap-2">
              <CategoryIcon icon={r.group?.icon} color={r.group?.color} size={26} />
              <span className="min-w-0"><span className="block truncate">{r.env.name}</span>
                <span className="block text-xs text-muted">{t("pots.everyMonth", { day: r.day })}{r.postedThisMonth ? ` · ${t("pots.loggedThisMonth")}` : ""}</span></span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className={`text-xs ${r.inDays <= 3 ? "font-semibold text-warn-text" : "text-muted"}`}>{r.inDays === 0 ? t("home.dueToday") : t("home.dueIn", { count: r.inDays })}</span>
              <span className="num font-semibold">{ils(r.amount, loc)}</span>
            </span>
          </button>
        ))}
        {/* Old-style bills without a subcategory: they can't be logged automatically until one is chosen. */}
        {cat.bills.map((bill, i) => (
          <Link key={bill.id} to={{ pathname: "/settings/bills", search: `?id=${bill.id}` }} state={{ from: "/pots" }}
            className={`flex items-center justify-between gap-3 py-2.5 text-sm text-ink no-underline ${i < cat.bills.length - 1 ? "border-b border-ink/5" : ""}`}>
            <span className="min-w-0"><span className="block truncate">{bill.name}</span><span className="block text-xs text-warn-text">{t("pots.pickCategory")}</span></span>
            <span className="num shrink-0 font-semibold">{ils(bill.amount, loc)}</span>
          </Link>
        ))}
      </section>
      {sheet && <CategorySheet hid={hid!} target={sheet} groups={cat.groups} envelopes={cat.envelopes} onClose={() => setSheet(null)} />}

      {editPot && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-ink/40 lg:place-items-center" role="dialog" aria-modal="true" aria-label={editPot.env ? editPot.env.name : t("pots.newPot")}>
          <div className="flex w-full max-w-[420px] flex-col gap-3 rounded-t-[24px] bg-surface p-5 pb-[calc(20px+env(safe-area-inset-bottom))] lg:rounded-[24px]">
            <h2 className="text-base font-bold">{editPot.env ? t("pots.editPot") : t("pots.newPot")}</h2>
            <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("mng.name")}</span>
              <input autoFocus value={editPot.name} onChange={(e) => setEditPot({ ...editPot, name: e.target.value })}
                className="h-11 rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-primary" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("pots.target")}</span>
                <input inputMode="decimal" value={editPot.target} onChange={(e) => setEditPot({ ...editPot, target: e.target.value.replace(/[^\d.,]/g, "") })}
                  placeholder="0" className="num h-11 rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-primary" /></label>
              <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("pots.targetDate")}</span>
                <input type="month" value={editPot.date} onChange={(e) => setEditPot({ ...editPot, date: e.target.value })}
                  className="h-11 rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-primary" /></label>
            </div>
            {editPot.env && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editPot.inTotal} onChange={(e) => setEditPot({ ...editPot, inTotal: e.target.checked })} className="size-4 accent-[#3d7a5f]" />
                {t("mng.inTotal")}
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void savePot()} className="h-12 flex-1 rounded-[14px] bg-primary font-semibold text-on-primary">{t("mng.save")}</button>
              <button type="button" onClick={() => setEditPot(null)} className="h-12 flex-1 rounded-[14px] bg-mint font-semibold">{t("plan.cancel")}</button>
            </div>
            {editPot.env && (
              <button type="button" onClick={() => { void updateEnvelope(hid!, editPot.env!.id, { archived: true }); setEditPot(null); }}
                className="h-10 text-sm font-semibold text-over-text">{t("pots.archivePot")}</button>
            )}
          </div>
        </div>
      )}

      {withdraw && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-ink/40 lg:place-items-center" role="dialog" aria-modal="true" aria-label={t("pots.withdrawTitle", { name: withdraw.name })}>
          <div className="flex w-full max-w-[420px] flex-col gap-3 rounded-t-[24px] bg-surface p-5 pb-[calc(20px+env(safe-area-inset-bottom))] lg:rounded-[24px]">
            <h2 className="text-base font-bold">{t("pots.withdrawTitle", { name: withdraw.name })}</h2>
            <label>
              <span className="sr-only">{t("pots.amount")}</span>
              <input autoFocus inputMode="decimal" value={amount} onChange={(e) => { setWError(false); setAmount(e.target.value.replace(/[^\d.,]/g, "")); }} placeholder="0"
                onKeyDown={(e) => { if (e.key === "Enter") doWithdraw(); if (e.key === "Escape") setWithdraw(null); }}
                className="num h-14 w-full rounded-[14px] border border-ink/15 bg-white px-4 text-2xl font-bold outline-none focus:border-primary" />
            </label>
            <DatePick value={wDay} onChange={setWDay} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={toIncome} onChange={(e) => setToIncome(e.target.checked)} className="size-4 accent-[#3d7a5f]" />
              {t("pots.toIncome")}
            </label>
            {wError && <p role="alert" className="text-sm font-semibold text-over-text">{t("pots.tooMuch")}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setWithdraw(null)} className="h-12 flex-1 rounded-[14px] bg-mint font-semibold">{t("plan.cancel")}</button>
              <button type="button" onClick={doWithdraw} className="h-12 flex-1 rounded-[14px] bg-primary font-semibold text-on-primary">{t("pots.confirm")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

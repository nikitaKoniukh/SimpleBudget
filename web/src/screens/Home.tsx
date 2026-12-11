import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { useMonth } from "../data/month";
import { envelopes, loanProgress, monthTotals, perDay, pots, upcomingBills } from "../lib/budget";
import { daysLeft, monthLabel, shiftMonth } from "../lib/month";
import { argbToHex, money } from "../lib/money";
import { initials, localName, MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { Icon } from "../components/Icon";

export function Home() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const loc = intlLocale(lang);
  const { search } = useLocation();
  const { household, memberName } = useSession();
  const [monthId, setMonthId] = useMonthParam();
  const m = useMonth(household?.id ?? null, monthId);

  const today = new Date();
  const totals = monthTotals(m.data);
  const left = daysLeft(monthId, today);
  const daily = perDay(totals.remaining, left);
  const env = envelopes(m.data);
  const bills = left > 0 ? upcomingBills(m.bills, today, 3) : [];
  const potViews = pots(m.data, m.potBalances).slice(0, 4);
  const activeLoans = m.loans.filter((l) => l.status === "active" && l.remainingBalance > 0).sort((a, b) => a.sortOrder - b.sortOrder);
  const outflow = totals.spent + totals.saved + totals.debtPaid;
  const spentPct = totals.income > 0 ? Math.min(100, (totals.spent / totals.income) * 100) : 0;
  const otherPct = totals.income > 0 ? Math.min(100 - spentPct, ((totals.saved + totals.debtPaid) / totals.income) * 100) : 0;
  const over = totals.remaining < 0;

  return (
    <div className="flex flex-col gap-3.5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" aria-label={t("prevMonth")} onClick={() => setMonthId(shiftMonth(monthId, -1))}
            className="grid h-11 w-9 place-items-center text-muted"><Icon name="back" size={20} stroke={2} className="rtl:rotate-180" /></button>
          <div>
            <div className="text-xs font-medium text-muted">{household?.name}</div>
            <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">{monthLabel(monthId, loc)}</h1>
          </div>
          <button type="button" aria-label={t("nextMonth")} onClick={() => setMonthId(shiftMonth(monthId, 1))}
            className="grid h-11 w-9 place-items-center text-muted"><Icon name="fwd" size={20} stroke={2} className="rtl:rotate-180" /></button>
        </div>
        <Link to={{ pathname: "/settings", search }} aria-label={t("nav.settings")} className="flex">
          {household?.memberIds.map((uid, i) => (
            <span key={uid} className="-ms-2 grid size-8 place-items-center rounded-full border-2 border-surface text-[13px] font-semibold text-white first:ms-0"
              style={{ background: MEMBER_COLORS[i % MEMBER_COLORS.length] }}>{initials(memberName(uid, "?"))}</span>
          ))}
        </Link>
      </header>

      {m.loading ? (
        <p className="panel p-5 text-muted">{t("loading")}</p>
      ) : !m.exists ? (
        <section className="panel p-5">
          <p className="font-semibold">{t("home.noMonth")}</p>
          <p className="mt-1 text-sm text-muted">{t("home.noMonthHint")}</p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-3.5">
            <section className="panel flex flex-col gap-3 p-[18px]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-muted">{over ? t("home.over") : t("home.left")}</div>
                  <div className={`num mt-0.5 font-display text-[40px] font-bold leading-tight tracking-[-1px] ${over ? "text-over-text" : "text-primary"}`}>
                    {money(totals.remaining, loc)}
                  </div>
                </div>
                {daily !== null && (
                  <div className="rounded-[12px] bg-mint px-2.5 py-2 text-end">
                    <div className="num text-[17px] font-bold">{money(Math.floor(daily), loc)}</div>
                    <div className="text-[11px] font-medium text-muted">{t("home.perDay", { count: left })}</div>
                  </div>
                )}
              </div>
              <div className="flex h-2 overflow-hidden rounded bg-mint" role="img"
                aria-label={`${t("home.spent")} ${money(outflow, loc)} / ${t("home.income")} ${money(totals.income, loc)}`}>
                <div className={over ? "bg-over" : "bg-primary"} style={{ width: `${over ? 100 : spentPct}%` }} />
                {!over && <div className="bg-[#9cc5b0]" style={{ width: `${otherPct}%` }} />}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  [t("home.income"), totals.income],
                  [t("home.spent"), totals.spent],
                  [t("home.saved"), totals.saved],
                ].map(([label, v]) => (
                  <div key={label as string} className="rounded-[10px] bg-mint/70 px-2.5 py-2">
                    <div className="text-[11px] font-semibold text-muted">{label}</div>
                    <div className="num mt-0.5 text-[15px] font-semibold">{money(v as number, loc)}</div>
                  </div>
                ))}
              </div>
            </section>

            {bills.length > 0 && (
              <section className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
                {bills.map(({ bill, inDays }) => (
                  <div key={bill.id}
                    className={`flex shrink-0 items-center gap-2 rounded-[12px] px-3 py-2 text-[13px] ${inDays <= 3 ? "bg-warn/15" : "bg-white/70"}`}>
                    {inDays <= 3 && <Icon name="bell" size={16} stroke={2} className="text-warn-text" />}
                    <span className={`font-semibold ${inDays <= 3 ? "text-warn-text" : ""}`}>
                      {bill.name} · {inDays === 0 ? t("home.dueToday") : t("home.dueIn", { count: inDays })}
                    </span>
                    <span className="num">{money(bill.amount, loc)}</span>
                  </div>
                ))}
              </section>
            )}

            {(potViews.length > 0 || activeLoans.length > 0) && (
              <section className="grid grid-cols-2 gap-2">
                {potViews.map((p) => (
                  <div key={p.pot.id} className="panel rounded-[16px] p-3">
                    <div className="truncate text-xs font-semibold text-muted">{localName(p.pot, lang)}</div>
                    <div className="num mt-1 text-base font-bold">{money(p.balance, loc)}</div>
                    {p.progress !== undefined && (
                      <>
                        <div className="mt-2 h-1 rounded-sm bg-mint"><div className="h-full rounded-sm bg-[#ffb74d]" style={{ width: `${p.progress * 100}%` }} /></div>
                        <div className="num mt-1.5 text-[11px] text-muted">{t("home.ofTarget", { pct: Math.round(p.progress * 100), target: money(p.target!, loc) })}</div>
                      </>
                    )}
                  </div>
                ))}
                {activeLoans.map((l) => {
                  const pr = loanProgress(l);
                  return (
                    <div key={l.id} className="panel rounded-[16px] p-3">
                      <div className="truncate text-xs font-semibold text-muted">{l.name}</div>
                      <div className="num mt-1 text-base font-bold">{money(l.remainingBalance, loc)}</div>
                      {pr !== null && <div className="mt-2 h-1 rounded-sm bg-[#f1e3e0]"><div className="h-full rounded-sm bg-[#e57373]" style={{ width: `${pr * 100}%` }} /></div>}
                      {l.type === "installment" && l.totalInstallments ? (
                        <div className="num mt-1.5 text-[11px] text-muted">{t("home.ofPayments", { paid: l.paidInstallments ?? 0, total: l.totalInstallments })}</div>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            )}
          </div>

          <section className="panel px-3.5 py-1.5">
            <div className="flex items-center justify-between px-0.5 pb-1 pt-2">
              <h2 className="text-[15px] font-bold">{t("home.envelopes")}</h2>
              <Link to={{ pathname: "/plan", search }} className="text-[13px] font-semibold text-primary no-underline">{t("home.plan")}</Link>
            </div>
            {env.map((e, i) => {
              const pct = e.planned > 0 ? Math.min(100, (e.spent / e.planned) * 100) : 100;
              const isOver = e.state === "over";
              return (
                <div key={e.category.id} className={`flex items-center gap-3 py-2.5 ${i < env.length - 1 ? "border-b border-ink/5" : ""}`}>
                  <div className="size-9 shrink-0 rounded-full" style={{ background: argbToHex(e.category.colorValue) }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className={`truncate ${isOver ? "font-semibold text-over-text" : ""}`}>{localName(e.category, lang)}</span>
                      <span className="num shrink-0">
                        <b className={`font-semibold ${isOver ? "text-over-text" : ""}`}>{money(e.spent, loc, { symbol: false })}</b>
                        <span className="text-muted"> / {money(e.planned, loc)}</span>
                      </span>
                    </div>
                    <div className="mt-[7px] flex items-center gap-2">
                      <div className="h-[5px] flex-1 rounded-[3px] bg-mint">
                        <div className={`h-full rounded-[3px] ${isOver ? "bg-over" : e.state === "warn" ? "bg-warn" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                      </div>
                      {isOver && <span className="num text-[11px] font-bold text-over-text">{t("home.overBy", { amount: money(e.spent - e.planned, loc, { symbol: false }) })}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      )}
      {m.error && <p role="alert" className="text-sm text-over-text">{m.error.message}</p>}
    </div>
  );
}

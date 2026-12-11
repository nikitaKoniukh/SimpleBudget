import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { useCatalog, useMonthTx, usePeriod } from "../v2/client";
import { groupRows, savingsPots, totals, upcoming } from "../v2/view";
import { perDay } from "../lib/budget";
import { daysLeft } from "../lib/month";
import { ils } from "../lib/money";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { Icon } from "../components/Icon";
import { MonthHeader } from "../components/MonthHeader";

export function Home() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { search } = useLocation();
  const { household } = useSession();
  const hid = household?.id ?? null;
  const [monthId, setMonthId] = useMonthParam();
  const cat = useCatalog(hid);
  const txs = useMonthTx(hid, monthId);
  const period = usePeriod(hid, monthId);

  const today = new Date();
  const tot = totals(txs.data, cat.envelopes);
  const left = daysLeft(monthId, today);
  const daily = perDay(tot.remaining, left);
  const rows = groupRows(cat.groups, cat.envelopes, txs.data, period.data);
  const bills = left > 0 ? upcoming(cat.bills, today, 3) : [];
  const pots = savingsPots(cat.groups, cat.envelopes).filter((p) => p.balance > 0 || p.env.target).slice(0, 4);
  const debts = cat.debts.filter((d) => d.status === "active" && d.remaining > 0);
  const over = tot.remaining < 0;
  const spentPct = tot.income > 0 ? Math.min(100, (tot.spent / tot.income) * 100) : 0;
  const otherPct = tot.income > 0 ? Math.min(100 - spentPct, ((tot.saved + tot.debtPaid) / tot.income) * 100) : 0;
  const loading = cat.loading || txs.loading || period.loading;
  const empty = !loading && !period.data && txs.data.length === 0;

  return (
    <div className="flex flex-col gap-3.5">
      <MonthHeader monthId={monthId} setMonthId={setMonthId} />
      {loading ? (
        <p className="panel p-5 text-muted">{t("loading")}</p>
      ) : empty ? (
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
                    {ils(tot.remaining, loc)}
                  </div>
                </div>
                {daily !== null && (
                  <div className="rounded-[12px] bg-mint px-2.5 py-2 text-end">
                    <div className="num text-[17px] font-bold">{ils(Math.floor(daily / 100) * 100, loc)}</div>
                    <div className="text-[11px] font-medium text-muted">{t("home.perDay", { count: left })}</div>
                  </div>
                )}
              </div>
              <div className="flex h-2 overflow-hidden rounded bg-mint" aria-hidden="true">
                <div className={over ? "bg-over" : "bg-primary"} style={{ width: `${over ? 100 : spentPct}%` }} />
                {!over && <div className="bg-[#9cc5b0]" style={{ width: `${otherPct}%` }} />}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([[t("home.income"), tot.income], [t("home.spent"), tot.spent], [t("home.saved"), tot.saved]] as const).map(([label, v]) => (
                  <div key={label} className="rounded-[10px] bg-mint/70 px-2.5 py-2">
                    <div className="text-[11px] font-semibold text-muted">{label}</div>
                    <div className="num mt-0.5 whitespace-nowrap text-[15px] font-semibold">{ils(Math.round(v / 100) * 100, loc)}</div>
                  </div>
                ))}
              </div>
            </section>

            {bills.length > 0 && (
              <section className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
                {bills.map(({ bill, inDays }) => (
                  <div key={bill.id} className={`flex shrink-0 items-center gap-2 rounded-[12px] px-3 py-2 text-[13px] ${inDays <= 3 ? "bg-warn/15" : "bg-white/70"}`}>
                    {inDays <= 3 && <Icon name="bell" size={16} stroke={2} className="text-warn-text" />}
                    <span className={`font-semibold ${inDays <= 3 ? "text-warn-text" : ""}`}>
                      {bill.name} · {inDays === 0 ? t("home.dueToday") : t("home.dueIn", { count: inDays })}
                    </span>
                    <span className="num">{ils(bill.amount, loc)}</span>
                  </div>
                ))}
              </section>
            )}

            {(pots.length > 0 || debts.length > 0) && (
              <section className="grid grid-cols-2 gap-2">
                {pots.map((p) => (
                  <Link key={p.env.id} to={{ pathname: "/pots", search }} className="panel rounded-[16px] p-3 text-ink no-underline">
                    <div className="truncate text-xs font-semibold text-muted">{p.env.name}</div>
                    <div className="num mt-1 text-base font-bold">{ils(p.balance, loc)}</div>
                    {p.progress !== undefined && (
                      <>
                        <div className="mt-2 h-1 rounded-sm bg-mint"><div className="h-full rounded-sm bg-[#ffb74d]" style={{ width: `${p.progress * 100}%` }} /></div>
                        <div className="num mt-1.5 text-[11px] text-muted">{t("home.ofTarget", { pct: Math.round(p.progress * 100), target: ils(p.env.target!, loc) })}</div>
                      </>
                    )}
                  </Link>
                ))}
                {debts.map((d) => {
                  const pr = d.kind === "installment" && d.totalInstallments ? d.paidInstallments / d.totalInstallments
                    : d.original > 0 ? 1 - d.remaining / d.original : null;
                  return (
                    <Link key={d.id} to={{ pathname: "/pots", search }} className="panel rounded-[16px] p-3 text-ink no-underline">
                      <div className="truncate text-xs font-semibold text-muted">{d.name}</div>
                      <div className="num mt-1 text-base font-bold">{ils(d.remaining, loc)}</div>
                      {pr !== null && <div className="mt-2 h-1 rounded-sm bg-[#f1e3e0]"><div className="h-full rounded-sm bg-[#e57373]" style={{ width: `${Math.min(1, pr) * 100}%` }} /></div>}
                      {d.kind === "installment" && d.totalInstallments ? (
                        <div className="num mt-1.5 text-[11px] text-muted">{t("home.ofPayments", { paid: d.paidInstallments, total: d.totalInstallments })}</div>
                      ) : null}
                    </Link>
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
            {rows.map((r, i) => {
              const pct = r.planned > 0 ? Math.min(100, (r.spent / r.planned) * 100) : 100;
              const isOver = r.state === "over";
              return (
                <Link key={r.group.id} to={{ pathname: "/activity", search: `?g=${r.group.id}${search ? "&" + search.slice(1) : ""}` }}
                  className={`flex items-center gap-3 py-2.5 text-ink no-underline ${i < rows.length - 1 ? "border-b border-ink/5" : ""}`}>
                  <div className="size-9 shrink-0 rounded-full" style={{ background: r.group.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className={`truncate ${isOver ? "font-semibold text-over-text" : ""}`}>{r.group.name}</span>
                      <span className="num shrink-0">
                        <b className={`font-semibold ${isOver ? "text-over-text" : ""}`}>{ils(r.spent, loc, { symbol: false })}</b>
                        <span className="text-muted"> / {ils(r.planned, loc)}</span>
                      </span>
                    </div>
                    <div className="mt-[7px] flex items-center gap-2">
                      <div className="h-[5px] flex-1 rounded-[3px] bg-mint">
                        <div className={`h-full rounded-[3px] ${isOver ? "bg-over" : r.state === "warn" ? "bg-warn" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                      </div>
                      {isOver && <span className="num text-[11px] font-bold text-over-text">{t("home.overBy", { amount: ils(r.spent - r.planned, loc, { symbol: false }) })}</span>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </section>
        </div>
      )}
      {(cat.error || txs.error) && <p role="alert" className="text-sm text-over-text">{(cat.error ?? txs.error)!.message}</p>}
    </div>
  );
}

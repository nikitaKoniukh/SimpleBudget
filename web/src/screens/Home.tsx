import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { useCatalog, useMonthTx, usePeriod, type Tx } from "../v2/client";
import { billPaid, groupRows, recurringItems, savingsPots, totals, upcoming } from "../v2/view";
import { daysLeft, monthIdOf, monthLabel, shiftMonth } from "../lib/month";
import { ils } from "../lib/money";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { Icon } from "../components/Icon";
import { MonthHeader } from "../components/MonthHeader";
import { SHARED } from "../v2/schema";
import { CategoryIcon } from "../lib/categoryStyle";

const OUT = new Set(["expense", "deposit", "loanPayment"]);

function SectionHead({ title, to, label }: { title: string; to?: { pathname: string; search: string }; label?: string }) {
  return (
    <div className="flex items-center justify-between px-1 pb-2">
      <h2 className="text-[15px] font-bold">{title}</h2>
      {to && <Link to={to} className="flex items-center text-[13px] font-semibold text-primary no-underline">{label}<Icon name="chevron" size={16} stroke={2} className="rtl:rotate-180" /></Link>}
    </div>
  );
}

export function Home() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { search } = useLocation();
  const { household, memberName, firebaseUser } = useSession();
  const hid = household?.id ?? null;
  const [monthId, setMonthId] = useMonthParam();
  const cat = useCatalog(hid);
  const txs = useMonthTx(hid, monthId);
  const period = usePeriod(hid, monthId);
  const prevMonth = shiftMonth(monthId, -1);
  const prevTx = useMonthTx(hid, prevMonth);

  const today = new Date();
  const isCurrent = monthId === monthIdOf(today);
  const tot = totals(txs.data, cat.envelopes);
  const left = daysLeft(monthId, today);
  const over = tot.remaining < 0;
  const rows = groupRows(cat.groups, cat.envelopes, txs.data, period.data)
    // Fixed monthly bills are paid in one go: being near 100% early is normal, only "over" matters.
    .map((r) => (r.group.kind === "monthly" && r.state === "warn" ? { ...r, state: "ok" as const } : r));
  // Everyday spending: groups of kind "spend" (not rent/bills, not savings).
  const daily_ = rows.filter((r) => r.group.kind === "spend");
  const varPlan = daily_.reduce((a, r) => a + r.planned, 0);
  const varSpent = daily_.reduce((a, r) => a + r.spent, 0);
  const spentShare = varPlan > 0 ? Math.min(1, varSpent / varPlan) : 0;
  // Spending outside the plan (no plan line, or a hidden category) — shown so rows add up to the total.
  const unplanned = rows.filter((r) => r.planned === 0 || r.group.archived).reduce((a, r) => a + r.spent, 0);
  const carry = prevTx.data.length ? totals(prevTx.data).remaining : 0;
  const budgets = rows.filter((r) => r.planned > 0 && !r.group.archived).sort((a, b) => b.spent / b.planned - a.spent / a.planned).slice(0, 5);
  // Due within 3 days of this month and not paid yet (paid early → no reminder).
  const bills = isCurrent ? upcoming(cat.bills, today, 10).filter((b) => b.inDays <= 3 && !(b.inDays < 28 && billPaid(b.bill, txs.data))) : [];
  // Monthly payments the app will post by itself in the next 3 days (just so they're not a surprise).
  const autopays = isCurrent ? recurringItems(cat.envelopes, cat.groups, today).filter((r) => r.inDays <= 3) : [];
  const recent = [...txs.data].filter((x) => x.type !== "adjustment" && !(x.type === "withdrawal" && x.linkedTx)).sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5);
  const potsTotal = savingsPots(cat.groups, cat.envelopes).filter((p) => p.env.includeInTotal).reduce((a, p) => a + p.balance, 0);
  const debtsTotal = cat.debts.filter((d) => d.status === "active").reduce((a, d) => a + d.remaining, 0);
  const loading = cat.loading || txs.loading || period.loading;

  const names = new Map<string, string>([...cat.envelopes, ...cat.sources, ...cat.debts].map((x) => [x.id, x.name] as [string, string]));
  const envGroup = new Map(cat.envelopes.map((e) => [e.id, e.groupId]));
  const groupOf = new Map(cat.groups.map((g) => [g.id, g]));
  const keep = search;
  const whoName = (uid: string) => uid === SHARED ? t("add2.shared") : memberName(uid, uid === firebaseUser?.uid ? firebaseUser.displayName ?? "" : "");

  const row = (x: Tx) => {
    const ref = names.get(x.envelopeId ?? x.sourceId ?? x.debtId ?? "") ?? t(`act.t_${x.type}`);
    const title = x.note?.replace(/#[\p{L}\p{N}_-]+/gu, "").trim() || ref;
    const g = groupOf.get(envGroup.get(x.envelopeId ?? "") ?? "");
    const icon = x.type === "income" ? "cash" : x.type === "loanPayment" ? "account_balance" : g?.icon;
    const color = x.type === "income" ? "#5f9c7f" : x.type === "loanPayment" ? "#a69c8c" : g?.color;
    return (
      <Link key={x.id} to={{ pathname: "/add", search: `?edit=${x.id}` }} className="flex items-center gap-3 py-2.5 text-ink no-underline">
        <CategoryIcon icon={icon} color={color} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{title}</span>
          <span className="block truncate text-xs text-muted">{ref !== title ? `${ref} · ` : ""}{whoName(x.memberId)}</span>
        </span>
        <span className={`num shrink-0 text-sm font-semibold ${x.type === "income" ? "text-primary" : ""}`}>
          {ils(x.type === "income" ? x.amount : OUT.has(x.type) ? -x.amount : x.amount, loc, { sign: x.type === "income", symbol: false })}
        </span>
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <MonthHeader monthId={monthId} setMonthId={setMonthId} />

      {loading ? (
        <div className="panel h-48 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            {/* Hero: one number to act on */}
            <section className="panel p-5">
              <div className="text-[13px] font-medium text-muted">
                {over ? t("h2.overMonth") : isCurrent ? t("h2.leftMonth") : t("h2.pastMonth")}
              </div>
              <div className={`num mt-1 font-display text-[46px] font-bold leading-none tracking-[-1.5px] ${over ? "text-over-text" : "text-primary"}`}>
                {ils(Math.round(Math.abs(tot.remaining) / 100) * 100, loc)}
              </div>
              {isCurrent && left > 0 && (
                <div className="mt-2 text-sm text-muted">{t("h2.days", { count: left })}</div>
              )}
              {carry !== 0 && (
                <div className="num mt-1 text-[13px] text-muted">
                  {t(carry > 0 ? "h2.carryPlus" : "h2.carryMinus", { amount: ils(Math.round(Math.abs(carry) / 100) * 100, loc), month: monthLabel(prevMonth, loc) })}
                </div>
              )}

              {varPlan > 0 && (<>
              <div className="num mt-5 flex items-baseline justify-between text-xs text-muted">
                <span>{t("h2.everyday")}</span>
                <span><b className="font-semibold text-ink">{ils(varSpent, loc, { symbol: false })}</b> / {ils(varPlan, loc)}</span>
              </div>
              <div className="relative mt-2 h-2.5 rounded-full bg-mint" aria-hidden="true">
                <div className={`h-full rounded-full ${varSpent > varPlan ? "bg-over" : "bg-primary"}`} style={{ width: `${spentShare * 100}%` }} />
              </div>
              </>)}

              <dl className="num mt-4 grid grid-cols-3 gap-2 border-t border-ink/5 pt-3.5">
                {([["h2.income", tot.income], ["h2.spent", tot.spent], ["h2.saved", tot.saved]] as const).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[11px] font-semibold text-muted">{t(k)}</dt>
                    <dd className="mt-0.5 whitespace-nowrap text-[15px] font-semibold">{ils(Math.round(v / 100) * 100, loc, { symbol: false })}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Only what needs action */}
            {bills.length > 0 && (
              <section className="panel px-4 py-1">
                <div className="flex items-center gap-2 pt-3 text-[13px] font-bold text-warn-text"><Icon name="alert" size={16} stroke={2} />{t("h2.attention")}</div>
                {bills.map(({ bill, inDays }) => (
                  <Link key={bill.id} to={{ pathname: "/settings/bills", search: `?id=${bill.id}` }} state={{ from: "/" }}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm text-ink no-underline">
                    <span className="truncate">{t("h2.billSoon", { name: bill.name, when: inDays === 0 ? t("home.dueToday") : t("home.dueIn", { count: inDays }) })}</span>
                    <span className="num shrink-0 font-semibold">{ils(bill.amount, loc)}</span>
                  </Link>
                ))}
              </section>
            )}

            {autopays.length > 0 && (
              <section className="panel px-4 py-1">
                <div className="flex items-center gap-2 pt-3 text-[13px] font-bold text-muted"><Icon name="repeat" size={16} stroke={2} />{t("h2.autopay")}</div>
                {autopays.map((r) => (
                  <Link key={r.env.id} to={{ pathname: "/budget", search: keep }} className="flex items-center justify-between gap-3 py-2.5 text-sm text-ink no-underline">
                    <span className="truncate">{r.env.name} · {r.inDays === 0 ? t("home.dueToday") : t("home.dueIn", { count: r.inDays })}</span>
                    <span className="num shrink-0 font-semibold">{ils(r.amount, loc)}</span>
                  </Link>
                ))}
              </section>
            )}

            <Link to={{ pathname: "/pots", search: keep }} className="panel flex items-center justify-between px-4 py-3.5 text-sm text-ink no-underline">
              <span className="num">{t("h2.capital", { pots: ils(potsTotal, loc), debts: ils(debtsTotal, loc) })}</span>
              <Icon name="chevron" size={18} stroke={2} className="text-muted rtl:rotate-180" />
            </Link>
          </div>

          <div className="flex flex-col gap-4">
            <section>
              <SectionHead title={t("h2.budgets")} to={{ pathname: "/activity", search: keep ? `${keep}&view=cat` : "?view=cat" }} label={t("h2.allCategories")} />
              <div className="panel px-4 py-1.5">
                {budgets.length === 0 ? (
                  <div className="flex items-center justify-between gap-3 py-3">
                    <span className="text-sm text-muted">{t("h2.noPlanHint")}</span>
                    <Link to={{ pathname: "/budget", search: keep }} className="shrink-0 rounded-[12px] bg-primary px-3 py-2 text-[13px] font-semibold text-on-primary no-underline">{t("h2.setPlan")}</Link>
                  </div>
                ) : budgets.map((r) => {
                  const pct = Math.min(1, r.spent / r.planned);
                  const leftAmt = r.planned - r.spent;
                  return (
                    <Link key={r.group.id} to={{ pathname: "/activity", search: `?g=${r.group.id}` }} className="flex items-center gap-3 py-2.5 text-ink no-underline">
                      <CategoryIcon icon={r.group.icon} color={r.group.color} size={36} />
                      <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate">{r.group.name}</span>
                        <span className={`num shrink-0 text-[13px] ${leftAmt < 0 ? "font-semibold text-over-text" : "text-muted"}`}>
                          {leftAmt < 0 ? t("h2.over", { amount: ils(-leftAmt, loc) }) : `${ils(leftAmt, loc)}`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-mint">
                        <div className={`h-full rounded-full ${r.state === "over" ? "bg-over" : r.state === "warn" ? "bg-warn" : "bg-primary"}`} style={{ width: `${pct * 100}%` }} />
                      </div>
                      </div>
                    </Link>
                  );
                })}
                {unplanned > 0 && (
                  <Link to={{ pathname: "/activity", search: keep }} className="flex items-center gap-3 border-t border-ink/5 py-2.5 text-ink no-underline">
                    <CategoryIcon icon="category" color="#a69c8c" size={36} />
                    <span className="min-w-0 flex-1 truncate text-sm">{t("h2.unplanned")}</span>
                    <span className="num shrink-0 text-[13px] text-muted">{ils(unplanned, loc)}</span>
                  </Link>
                )}
              </div>
            </section>

            {recent.length > 0 && (
              <section>
                <SectionHead title={t("h2.recent")} to={{ pathname: "/activity", search: keep }} label={t("h2.all")} />
                <div className="panel divide-y divide-ink/5 px-4 py-0.5">{recent.map(row)}</div>
              </section>
            )}
          </div>
        </div>
      )}
      {(cat.error || txs.error) && <p role="alert" className="text-sm text-over-text">{(cat.error ?? txs.error)!.message}</p>}
    </div>
  );
}

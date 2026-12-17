import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { deleteTx, useCatalog, useMonthTx, usePeriod, useTxSearch, type Tx } from "../v2/client";
import { matchesSearch } from "../v2/view";
import { ils } from "../lib/money";
import { MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { MonthHeader } from "../components/MonthHeader";
import { Icon } from "../components/Icon";
import { SHARED } from "../v2/schema";
import { CategoryIcon } from "../lib/categoryStyle";

type TypeFilter = "all" | "expense" | "income";
const OUT = new Set(["expense", "deposit", "loanPayment"]);

export function Activity() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { household, memberName, firebaseUser } = useSession();
  const hid = household?.id ?? null;
  const [monthId, setMonthId] = useMonthParam();
  const [params, setParams] = useSearchParams();
  const groupFilter = params.get("g");
  const [q, setQ] = useState("");
  const [who, setWho] = useState<string | null>(null);
  const [type, setType] = useState<TypeFilter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  // Same list, two views: by day (default) or by category → subcategory → entries. Kept in the URL.
  const view = params.get("view") === "cat" ? "cat" : "day";
  const setView = (v: "day" | "cat") => { if (v === "cat") params.set("view", "cat"); else params.delete("view"); setParams(params, { replace: true }); };
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(groupFilter ? [groupFilter] : []));
  const [openEnvs, setOpenEnvs] = useState<Set<string>>(new Set());
  const flip = (set: (f: (s: Set<string>) => Set<string>) => void, id: string) =>
    set((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });

  const cat = useCatalog(hid);
  const tagOnly = /^#[\p{L}\p{N}_-]+$/u.test(q.trim()) ? q.trim().slice(1).toLowerCase() : null;
  const searching = q.trim().length > 0;
  const month = useMonthTx(hid, monthId);
  const search = useTxSearch(searching ? hid : null, tagOnly);
  const source = searching ? search : month;
  const period = usePeriod(hid, monthId);

  const names = useMemo(() => new Map<string, string>([
    ...cat.envelopes.map((e) => [e.id, e.name] as [string, string]),
    ...cat.sources.map((s) => [s.id, s.name] as [string, string]),
    ...cat.debts.map((d) => [d.id, d.name] as [string, string]),
  ]), [cat]);
  const envGroup = useMemo(() => new Map(cat.envelopes.map((e) => [e.id, e.groupId])), [cat.envelopes]);
  const groupOf = useMemo(() => new Map(cat.groups.map((g) => [g.id, g])), [cat.groups]);

  // A withdrawal from a pot credited as income is one event: show it once, as money coming into the month.
  // Linked pairs carry linkedTx; older ones are matched by amount, time and the pot's name in the note.
  const { pairOf, folded } = useMemo(() => {
    const fromSavings = new Set(cat.sources.filter((x) => ["из накоплений", "from savings", "מהחיסכון"].includes(x.name.trim().toLowerCase())).map((x) => x.id));
    const byId = new Map(source.data.map((x) => [x.id, x]));
    const pairOf = new Map<string, Tx>(), folded = new Set<string>();
    const withdrawals = source.data.filter((x) => x.type === "withdrawal");
    for (const inc of source.data) {
      if (inc.type !== "income") continue;
      let w = inc.linkedTx ? byId.get(inc.linkedTx) : undefined;
      if (!w && !inc.linkedTx && inc.sourceId && fromSavings.has(inc.sourceId))
        w = withdrawals.find((x) => !pairOf.has(x.id) && x.amount === inc.amount && Math.abs(x.date.getTime() - inc.date.getTime()) < 5 * 60_000
          && (!inc.note || names.get(x.envelopeId ?? "") === inc.note.trim()));
      if (w && w.type === "withdrawal") { pairOf.set(w.id, inc); folded.add(inc.id); }
    }
    return { pairOf, folded };
  }, [source.data, cat.sources, names]);

  const list = useMemo(() => source.data
    .filter((x) => !folded.has(x.id))
    .filter((x) => !who || x.memberId === who)
    .filter((x) => type === "all" || (type === "income" ? x.type === "income" || pairOf.has(x.id) : x.type === "expense"))
    .filter((x) => !groupFilter || (x.envelopeId && envGroup.get(x.envelopeId) === groupFilter))
    .filter((x) => tagOnly ? true : matchesSearch(x, q.trim(), names))
    .filter((x) => x.type !== "adjustment")
    .sort((a, b) => b.date.getTime() - a.date.getTime()),
  [source.data, who, type, groupFilter, q, tagOnly, names, envGroup, folded, pairOf]);

  const tags = useMemo(() => {
    const c = new Map<string, number>();
    for (const x of month.data) for (const tag of x.tags) c.set(tag, (c.get(tag) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([tag]) => tag);
  }, [month.data]);

  const days = useMemo(() => {
    const out: { key: string; date: Date; items: Tx[]; net: number }[] = [];
    for (const x of list) {
      const key = x.date.toDateString();
      let d = out[out.length - 1];
      if (!d || d.key !== key) { d = { key, date: x.date, items: [], net: 0 }; out.push(d); }
      d.items.push(x);
      d.net += x.type === "income" || pairOf.has(x.id) ? x.amount : OUT.has(x.type) ? -x.amount : 0;
    }
    return out;
  }, [list]);

  type Sub = { id: string; name: string; total: number; plan: number; items: Tx[] };
  type Bucket = { id: string; name: string; icon?: string; color?: string; total: number; plan: number; income: boolean; subs: Sub[]; count: number };
  const buckets = useMemo(() => {
    const map = new Map<string, Bucket>();
    const plan = period.data?.plan ?? {};
    for (const x of list) {
      const g = x.envelopeId ? groupOf.get(envGroup.get(x.envelopeId) ?? "") : undefined;
      const key = x.type === "income" || pairOf.has(x.id) ? "__income" : x.type === "loanPayment" ? "__loans" : g?.id ?? "__other";
      const b = map.get(key) ?? map.set(key, {
        id: key, income: key === "__income", total: 0, plan: 0, subs: [], count: 0,
        name: key === "__income" ? t("act.incomes") : key === "__loans" ? t("ins.loans") : g?.name ?? t("ins.other"),
        icon: key === "__income" ? "cash" : key === "__loans" ? "account_balance" : g?.icon,
        color: key === "__income" ? "#5f9c7f" : key === "__loans" ? "#a69c8c" : g?.color,
      }).get(key)!;
      const subId = pairOf.has(x.id) ? `pot:${x.envelopeId}` : x.envelopeId ?? x.sourceId ?? x.debtId ?? "—";
      let sub = b.subs.find((y) => y.id === subId);
      if (!sub) { sub = { id: subId, name: pairOf.has(x.id) ? t("act.fromPot", { name: names.get(x.envelopeId ?? "") ?? "" }) : names.get(subId) ?? t(`act.t_${x.type}`), total: 0, plan: searching ? 0 : plan[subId]?.amount ?? 0, items: [] }; b.subs.push(sub); b.plan += sub.plan; }
      sub.items.push(x); sub.total += x.amount; b.total += x.amount; b.count++;
    }
    const out = [...map.values()];
    for (const b of out) b.subs.sort((a, c) => c.total - a.total);
    return out.sort((a, c) => Number(a.income) - Number(c.income) || c.total - a.total);
  }, [list, period.data, groupOf, envGroup, names, searching, t, pairOf]);
  const outTotal = buckets.filter((b) => !b.income).reduce((a, b) => a + b.total, 0);

  const total = list.reduce((a, x) => a + (x.type === "income" ? 0 : OUT.has(x.type) ? x.amount : 0), 0);
  const dayLabel = (d: Date) => {
    const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
    const base = d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
    if (d.toDateString() === today.toDateString()) return `${t("act.today")}, ${d.toLocaleDateString(loc, { day: "numeric", month: "long" })}`;
    if (d.toDateString() === y.toDateString()) return `${t("act.yesterday")}, ${d.toLocaleDateString(loc, { day: "numeric", month: "long" })}`;
    return base.charAt(0).toUpperCase() + base.slice(1);
  };
  const members = [...(household?.memberIds ?? []), SHARED];
  const whoName = (uid: string) => uid === SHARED ? t("add2.shared") : memberName(uid, uid === firebaseUser?.uid ? firebaseUser.displayName ?? "" : "");
  const chip = (on: boolean) => `h-[34px] shrink-0 rounded-full px-3.5 text-[13px] ${on ? "bg-primary font-semibold text-on-primary" : "bg-white/70 text-ink"}`;

  const row = (x: Tx, last: boolean, withDate = false) => {
              const grp = groupOf.get(envGroup.get(x.envelopeId ?? "") ?? "");
              const icon = x.type === "income" ? "cash" : x.type === "loanPayment" ? "account_balance" : grp?.icon;
              const color = x.type === "income" ? "#5f9c7f" : x.type === "loanPayment" ? "#a69c8c" : grp?.color;
              const pair = pairOf.get(x.id);
              const ref = pair ? t("act.toBudget") : names.get(x.envelopeId ?? x.sourceId ?? x.debtId ?? "") ?? "";
              const title = pair ? t("act.fromPot", { name: names.get(x.envelopeId ?? "") ?? "" })
                : x.note?.replace(/#[\p{L}\p{N}_-]+/gu, "").trim() || ref || t(`act.t_${x.type}`);
              const mi = household?.memberIds.indexOf(x.memberId) ?? -1;
              const isOpen = open === x.id;
              return (
                <div key={x.id} className={last ? "" : "border-b border-ink/5"}>
                  <button type="button" onClick={() => { setOpen(isOpen ? null : x.id); setArmed(null); }} aria-expanded={isOpen}
                    className="flex w-full items-center gap-3 py-2.5 text-start">
                    <CategoryIcon icon={icon} color={color} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{title}</span>
                      <span className="block truncate text-xs text-muted">
                        {withDate && `${x.date.toLocaleDateString(loc, { day: "numeric", month: "short" })} · `}
                        {[ref !== title ? ref : t(`act.t_${x.type}`)].filter(Boolean).join("")}
                        {" · "}
                        <b className="font-semibold" style={{ color: mi >= 0 ? MEMBER_COLORS[mi % MEMBER_COLORS.length] : undefined }}>{whoName(x.memberId)}</b>
                        {x.tags.map((tag) => ` #${tag}`).join("")}
                        {x.pending && <span className="text-warn-text"> · {t("act.pending")}</span>}
                      </span>
                    </span>
                    <span className={`num shrink-0 text-sm font-semibold ${x.type === "income" || pair ? "text-primary" : ""}`}>
                      {ils(x.type === "income" || pair ? x.amount : OUT.has(x.type) ? -x.amount : x.amount, loc, { sign: x.type === "income" || !!pair, symbol: false })}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="flex items-center justify-between gap-3 pb-3 ps-12">
                      <span className="text-xs text-muted">
                        {x.date.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="flex gap-2">
                      {x.type !== "adjustment" && (
                        <Link to={{ pathname: "/add", search: `?edit=${x.id}${pair && !x.linkedTx ? `&pair=${pair.id}` : ""}` }}
                          className="grid h-9 place-items-center rounded-[10px] bg-mint px-3 text-[13px] font-semibold text-ink no-underline">{t("act.edit")}</Link>
                      )}
                      {armed === x.id ? (
                        <button type="button" onClick={() => { if (hid) { void deleteTx(hid, x.id); if (pair) void deleteTx(hid, pair.id); } setOpen(null); setArmed(null); }}
                          className="h-9 rounded-[10px] bg-over px-3 text-[13px] font-semibold text-white">
                          {t("act.confirmDelete", { amount: ils(x.amount, loc) })}
                        </button>
                      ) : (
                        <button type="button" onClick={() => setArmed(x.id)}
                          className="h-9 rounded-[10px] bg-over/15 px-3 text-[13px] font-semibold text-over-text">
                          {t("act.delete")}
                        </button>
                      )}
                      </span>
                    </div>
                  )}
                </div>
              );
  };

  return (
    <div className="flex flex-col gap-3">
      {searching ? (
        <h1 className="font-display text-[26px] font-semibold leading-[44px] tracking-tight">{t("act.title")}</h1>
      ) : (
        <MonthHeader monthId={monthId} setMonthId={setMonthId} title={t("act.title")} />
      )}

      <label className="flex h-[46px] items-center gap-2 rounded-[14px] border-[1.5px] border-primary bg-white px-3.5">
        <Icon name="search" size={18} className="text-muted" />
        <span className="sr-only">{t("act.search")}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("act.search")}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
        {q && <button type="button" onClick={() => setQ("")} className="text-sm font-semibold text-primary">{t("act.clear")}</button>}
      </label>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
        <button type="button" aria-pressed={!who} onClick={() => setWho(null)} className={chip(!who)}>{t("act.all")}</button>
        {members.map((uid) => (
          <button key={uid} type="button" aria-pressed={who === uid} onClick={() => setWho(who === uid ? null : uid)} className={chip(who === uid)}>{whoName(uid)}</button>
        ))}
        <button type="button" aria-pressed={type === "expense"} onClick={() => setType(type === "expense" ? "all" : "expense")} className={chip(type === "expense")}>{t("act.expenses")}</button>
        <button type="button" aria-pressed={type === "income"} onClick={() => setType(type === "income" ? "all" : "income")} className={chip(type === "income")}>{t("act.incomes")}</button>
        {groupFilter && (
          <button type="button" onClick={() => { params.delete("g"); setParams(params, { replace: true }); }}
            className="flex h-[34px] items-center gap-1.5 rounded-[12px] bg-ink px-3 text-[13px] font-semibold text-white">
            {cat.groups.find((g) => g.id === groupFilter)?.name}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
      </div>

      <div role="tablist" aria-label={t("act.viewLabel")} className="grid grid-cols-2 rounded-[14px] bg-mint p-[3px] lg:max-w-xs">
        {(["day", "cat"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`rounded-[11px] py-2 text-[13px] ${view === v ? "bg-white font-semibold text-ink shadow-sm" : "text-muted"}`}>
            {v === "day" ? t("act.byDay") : t("act.byCategory")}
          </button>
        ))}
      </div>

      {tags.length > 0 && !searching && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-muted">{t("act.tags")}</span>
          {tags.map((tag) => (
            <button key={tag} type="button" onClick={() => setQ(`#${tag}`)}
              className="rounded-[8px] bg-primary/12 px-2 py-1 text-xs font-semibold text-primary-dark">#{tag}</button>
          ))}
        </div>
      )}

      {list.length > 0 && (
        <p className="num rounded-[12px] bg-white/60 px-3.5 py-2.5 text-[13px] text-muted">
          {t("act.total", { count: list.length, amount: ils(total, loc) })}
        </p>
      )}

      {source.loading ? (
        <p className="panel p-5 text-muted">{t("loading")}</p>
      ) : days.length === 0 ? (
        <p className="panel p-5 text-muted">{t("act.empty")}</p>
      ) : view === "cat" ? (
        buckets.map((b) => {
          const isOpen = openGroups.has(b.id);
          return (
            <section key={b.id} className="panel overflow-hidden">
              <button type="button" onClick={() => flip(setOpenGroups, b.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-3.5 py-3 text-start">
                <CategoryIcon icon={b.icon} color={b.color} size={38} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{b.name}</span>
                  <span className="num block text-xs text-muted">
                    {t("act.entries", { count: b.count })}
                    {!b.income && outTotal > 0 && ` · ${Math.round((b.total / outTotal) * 100)}%`}
                    {b.plan > 0 && ` · ${t("act.ofPlan", { amount: ils(b.plan, loc) })}`}
                  </span>
                </span>
                <span className={`num shrink-0 text-[15px] font-bold ${b.income ? "text-primary" : b.plan > 0 && b.total > b.plan ? "text-over-text" : ""}`}>{ils(b.total, loc)}</span>
                <Icon name="chevron" size={16} stroke={2} className={`shrink-0 text-muted transition-transform ${isOpen ? "rotate-90" : "rtl:rotate-180"}`} />
              </button>
              {b.plan > 0 && (
                <div className="mx-3.5 -mt-1 mb-3 h-1.5 overflow-hidden rounded-full bg-ink/5">
                  <div className={`h-full rounded-full ${b.total > b.plan ? "bg-over" : "bg-primary"}`} style={{ width: `${Math.min(100, (b.total / b.plan) * 100)}%` }} />
                </div>
              )}
              {isOpen && (
                <div className="border-t border-ink/5 px-3.5 pb-1">
                  {b.subs.map((sub, si) => {
                    const subOpen = openEnvs.has(`${b.id}/${sub.id}`);
                    return (
                      <div key={sub.id} className={si < b.subs.length - 1 ? "border-b border-ink/5" : ""}>
                        <button type="button" onClick={() => flip(setOpenEnvs, `${b.id}/${sub.id}`)} aria-expanded={subOpen}
                          className="flex w-full items-center gap-2 py-2.5 ps-[50px] text-start">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{sub.name}</span>
                            <span className="num block text-xs text-muted">
                              {t("act.entries", { count: sub.items.length })}{sub.plan > 0 && ` · ${t("act.ofPlan", { amount: ils(sub.plan, loc) })}`}
                            </span>
                          </span>
                          <span className={`num shrink-0 text-sm font-semibold ${sub.plan > 0 && sub.total > sub.plan ? "text-over-text" : ""}`}>{ils(sub.total, loc)}</span>
                          <Icon name="chevron" size={14} stroke={2} className={`shrink-0 text-muted transition-transform ${subOpen ? "rotate-90" : "rtl:rotate-180"}`} />
                        </button>
                        {subOpen && (
                          <div className="mb-2 rounded-[12px] bg-mint/40 px-2.5">
                            {sub.items.map((x, i) => row(x, i === sub.items.length - 1, true))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      ) : (
        days.map((d) => (
          <section key={d.key} className="panel px-3.5 py-1">
            <div className="flex justify-between pb-1 pt-2.5 text-xs font-semibold text-muted">
              <span>{dayLabel(d.date)}</span>
              <span className="num">{ils(d.net, loc, { sign: true })}</span>
            </div>
            {d.items.map((x, i) => row(x, i === d.items.length - 1))}
          </section>
        ))
      )}
    </div>
  );
}

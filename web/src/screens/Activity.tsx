import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { deleteTx, useCatalog, useMonthTx, useTxSearch, type Tx } from "../v2/client";
import { matchesSearch } from "../v2/view";
import { ils } from "../lib/money";
import { MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { MonthHeader } from "../components/MonthHeader";
import { Icon } from "../components/Icon";
import { SHARED } from "../v2/schema";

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

  const cat = useCatalog(hid);
  const tagOnly = /^#[\p{L}\p{N}_-]+$/u.test(q.trim()) ? q.trim().slice(1).toLowerCase() : null;
  const searching = q.trim().length > 0;
  const month = useMonthTx(hid, monthId);
  const search = useTxSearch(searching ? hid : null, tagOnly);
  const source = searching ? search : month;

  const names = useMemo(() => new Map<string, string>([
    ...cat.envelopes.map((e) => [e.id, e.name] as [string, string]),
    ...cat.sources.map((s) => [s.id, s.name] as [string, string]),
    ...cat.debts.map((d) => [d.id, d.name] as [string, string]),
  ]), [cat]);
  const envGroup = useMemo(() => new Map(cat.envelopes.map((e) => [e.id, e.groupId])), [cat.envelopes]);
  const groupColor = useMemo(() => new Map(cat.groups.map((g) => [g.id, g.color])), [cat.groups]);

  const list = useMemo(() => source.data
    .filter((x) => !who || x.memberId === who)
    .filter((x) => type === "all" || (type === "income" ? x.type === "income" : x.type === "expense"))
    .filter((x) => !groupFilter || (x.envelopeId && envGroup.get(x.envelopeId) === groupFilter))
    .filter((x) => tagOnly ? true : matchesSearch(x, q.trim(), names))
    .filter((x) => x.type !== "adjustment")
    .sort((a, b) => b.date.getTime() - a.date.getTime()),
  [source.data, who, type, groupFilter, q, tagOnly, names, envGroup]);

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
      d.net += x.type === "income" ? x.amount : OUT.has(x.type) ? -x.amount : 0;
    }
    return out;
  }, [list]);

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
  const chip = (on: boolean) => `h-[34px] rounded-[12px] px-3 text-[13px] ${on ? "bg-primary font-semibold text-on-primary" : "bg-white/70 text-ink"}`;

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

      <div className="flex flex-wrap gap-1.5">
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
      ) : (
        days.map((d) => (
          <section key={d.key} className="panel px-3.5 py-1">
            <div className="flex justify-between pb-1 pt-2.5 text-xs font-semibold text-muted">
              <span>{dayLabel(d.date)}</span>
              <span className="num">{ils(d.net, loc, { sign: true })}</span>
            </div>
            {d.items.map((x, i) => {
              const color = x.type === "income" ? "#3d7a5f" : groupColor.get(envGroup.get(x.envelopeId ?? "") ?? "") ?? "#d7d2c8";
              const ref = names.get(x.envelopeId ?? x.sourceId ?? x.debtId ?? "") ?? "";
              const title = x.note?.replace(/#[\p{L}\p{N}_-]+/gu, "").trim() || ref || t(`act.t_${x.type}`);
              const mi = household?.memberIds.indexOf(x.memberId) ?? -1;
              const isOpen = open === x.id;
              return (
                <div key={x.id} className={i < d.items.length - 1 ? "border-b border-ink/5" : ""}>
                  <button type="button" onClick={() => { setOpen(isOpen ? null : x.id); setArmed(null); }} aria-expanded={isOpen}
                    className="flex w-full items-center gap-3 py-2.5 text-start">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: x.type === "income" ? "#e8f0eb" : color }}>
                      {x.type === "income" && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3d7a5f" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{title}</span>
                      <span className="block truncate text-xs text-muted">
                        {[ref !== title ? ref : t(`act.t_${x.type}`)].filter(Boolean).join("")}
                        {" · "}
                        <b className="font-semibold" style={{ color: mi >= 0 ? MEMBER_COLORS[mi % MEMBER_COLORS.length] : undefined }}>{whoName(x.memberId)}</b>
                        {x.tags.map((tag) => ` #${tag}`).join("")}
                        {x.pending && <span className="text-warn-text"> · {t("act.pending")}</span>}
                      </span>
                    </span>
                    <span className={`num shrink-0 text-sm font-semibold ${x.type === "income" ? "text-primary" : ""}`}>
                      {ils(x.type === "income" ? x.amount : OUT.has(x.type) ? -x.amount : x.amount, loc, { sign: x.type === "income", symbol: false })}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="flex items-center justify-between gap-3 pb-3 ps-12">
                      <span className="text-xs text-muted">
                        {x.date.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="flex gap-2">
                      {x.type !== "adjustment" && (
                        <Link to={{ pathname: "/add", search: `?edit=${x.id}` }}
                          className="grid h-9 place-items-center rounded-[10px] bg-mint px-3 text-[13px] font-semibold text-ink no-underline">{t("act.edit")}</Link>
                      )}
                      {armed === x.id ? (
                        <button type="button" onClick={() => { if (hid) void deleteTx(hid, x.id); setOpen(null); setArmed(null); }}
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
            })}
          </section>
        ))
      )}
    </div>
  );
}

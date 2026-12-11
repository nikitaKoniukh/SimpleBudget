import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { useCatalog, useMonthTx, usePeriods } from "../v2/client";
import { periodSummary, SHARED, type PeriodSummary } from "../v2/schema";
import { liveSet } from "../v2/view";
import { monthIdOf, shiftMonth } from "../lib/month";
import { ils } from "../lib/money";
import { MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { tintFor } from "../lib/categoryStyle";

type Range = 1 | 6 | 12;

export function Stats() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { household, memberName, firebaseUser } = useSession();
  const hid = household?.id ?? null;
  const [range, setRange] = useState<Range>(6);
  const current = monthIdOf(new Date());
  const cat = useCatalog(hid);
  const periods = usePeriods(hid);
  const currentTx = useMonthTx(hid, current);

  // Current month from live transactions (always fresh); earlier months from stored summaries.
  const byMonth = useMemo(() => {
    const map = new Map<string, PeriodSummary>();
    for (const p of periods.data) if (p.summary) map.set(p.id, p.summary);
    const plan = periods.data.find((p) => p.id === current)?.plan ?? {};
    map.set(current, periodSummary(currentTx.data, liveSet(cat.envelopes), plan));
    return map;
  }, [periods.data, currentTx.data, cat.envelopes, current]);

  const months = Array.from({ length: range === 1 ? 6 : range }, (_, i) => shiftMonth(current, -(range === 1 ? 5 : range - 1) + i));
  const inRange = months.slice(range === 1 ? -1 : 0);
  const sums = inRange.map((m) => byMonth.get(m)).filter((x): x is PeriodSummary => !!x);
  const maxBar = Math.max(1, ...months.map((m) => Math.max(byMonth.get(m)?.income ?? 0, byMonth.get(m)?.spent ?? 0)));
  const savedTotal = sums.reduce((a, s) => a + s.saved, 0);

  const envGroup = new Map(cat.envelopes.map((e) => [e.id, e.groupId]));
  const byGroup = new Map<string, number>();
  for (const s of sums) for (const [env, v] of Object.entries(s.byEnvelope)) {
    const g = envGroup.get(env); if (g && v.spent) byGroup.set(g, (byGroup.get(g) ?? 0) + v.spent);
  }
  const groupSlices = cat.groups.filter((g) => byGroup.get(g.id)).map((g) => ({ g, v: byGroup.get(g.id)! })).sort((a, b) => b.v - a.v);
  const spentTotal = groupSlices.reduce((a, x) => a + x.v, 0);

  const byMember = new Map<string, number>();
  for (const s of sums) for (const [uid, v] of Object.entries(s.byMember)) byMember.set(uid, (byMember.get(uid) ?? 0) + v);
  const memberTotal = [...byMember.values()].reduce((a, b) => a + b, 0);

  const tagSums = new Map<string, number>();
  for (const x of currentTx.data) if (x.type === "expense") for (const tag of x.tags) tagSums.set(tag, (tagSums.get(tag) ?? 0) + x.amount);
  const topTags = [...tagSums.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const R = 48, C = 2 * Math.PI * R;
  let offset = 0;
  const memberIds = [...(household?.memberIds ?? []), SHARED];
  const whoName = (uid: string) => uid === SHARED ? t("add2.shared") : memberName(uid, uid === firebaseUser?.uid ? firebaseUser.displayName ?? "" : "");
  const short = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString(loc, { month: "short" }).replace(".", "");

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-[26px] font-semibold leading-[44px] tracking-tight">{t("stats.title")}</h1>
        <div role="tablist" className="flex rounded-[12px] bg-mint p-[3px]">
          {([1, 6, 12] as Range[]).map((r) => (
            <button key={r} type="button" role="tab" aria-selected={range === r} onClick={() => setRange(r)}
              className={`rounded-[10px] px-3 py-[7px] text-[13px] ${range === r ? "bg-white font-semibold text-ink" : "text-muted"}`}>
              {r === 1 ? t("stats.month") : r === 6 ? t("stats.months6") : t("stats.year")}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <section className="panel p-4">
          <h2 className="text-[15px] font-bold">{t("stats.incomeVsSpend")}</h2>
          <div className="mt-3.5 flex h-[130px] items-end justify-between gap-1" role="img" aria-label={t("stats.incomeVsSpend")}>
            {months.map((m) => {
              const s = byMonth.get(m);
              const over = s ? s.spent + s.saved + s.debtPaid > s.income : false;
              const sel = inRange.includes(m);
              return (
                <div key={m} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <div className={`flex h-[106px] items-end gap-[3px] ${sel ? "" : "opacity-45"}`}>
                    <div className="w-2.5 rounded-t-[4px] bg-primary sm:w-3.5" style={{ height: `${((s?.income ?? 0) / maxBar) * 100}%` }} title={s ? ils(s.income, loc) : ""} />
                    <div className={`w-2.5 rounded-t-[4px] sm:w-3.5 ${over ? "bg-over" : "bg-[#c8ddd1]"}`} style={{ height: `${((s?.spent ?? 0) / maxBar) * 100}%` }} title={s ? ils(s.spent, loc) : ""} />
                  </div>
                  <span className={`text-[11px] ${m === current ? "font-bold" : "text-muted"}`}>{short(m)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2.5 flex gap-3.5 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-primary" />{t("stats.income")}</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[#c8ddd1]" />{t("stats.spend")}</span>
            <span className="num ms-auto">{t("stats.saved", { amount: ils(Math.round(savedTotal / 100) * 100, loc) })}</span>
          </div>
        </section>

        <section className="panel p-4">
          <h2 className="mb-3 text-[15px] font-bold">{t("stats.byCategory")}</h2>
          {spentTotal === 0 ? <p className="text-sm text-muted">{t("stats.noData")}</p> : (
            <div className="flex items-center gap-4">
              <div className="relative size-[116px] shrink-0">
                <svg width="116" height="116" viewBox="0 0 116 116" role="img" aria-label={t("stats.byCategory")}>
                  <g transform="rotate(-90 58 58)" fill="none" strokeWidth="16">
                    {groupSlices.map(({ g, v }) => {
                      const len = (v / spentTotal) * C;
                      const el = <circle key={g.id} cx="58" cy="58" r={R} stroke={tintFor(g.color).solid} strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-offset} />;
                      offset += len;
                      return el;
                    })}
                  </g>
                </svg>
                <div className="absolute inset-0 grid place-items-center text-center"><div className="num text-[15px] font-bold">{ils(Math.round(spentTotal / 100) * 100, loc, { symbol: false })}</div></div>
              </div>
              <ul className="num flex min-w-0 flex-1 flex-col gap-1.5 text-[13px]">
                {groupSlices.slice(0, 7).map(({ g, v }) => (
                  <li key={g.id} className="flex items-center gap-1.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: tintFor(g.color).solid }} />
                    <span className="min-w-0 flex-1 truncate">{g.name}</span>
                    <b className="font-semibold">{Math.round((v / spentTotal) * 100)}%</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel flex flex-col gap-2.5 p-4">
          <h2 className="text-[15px] font-bold">{t("stats.byMember")}</h2>
          {memberTotal === 0 ? <p className="text-sm text-muted">{t("stats.noData")}</p> : (
            <>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]">
                {memberIds.filter((u) => byMember.get(u)).map((uid) => (
                  <div key={uid} style={{ width: `${(byMember.get(uid)! / memberTotal) * 100}%`, background: uid === SHARED ? "#d7d2c8" : MEMBER_COLORS[memberIds.indexOf(uid) % MEMBER_COLORS.length] }} />
                ))}
              </div>
              <ul className="num flex flex-col gap-1 text-[13px]">
                {memberIds.filter((u) => byMember.get(u)).map((uid) => (
                  <li key={uid} className="flex justify-between"><b className="font-semibold">{whoName(uid)}</b><span>{ils(Math.round(byMember.get(uid)! / 100) * 100, loc)} · {Math.round((byMember.get(uid)! / memberTotal) * 100)}%</span></li>
                ))}
              </ul>
            </>
          )}
          {topTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {topTags.map(([tag, v]) => (
                <span key={tag} className="num rounded-[8px] bg-primary/12 px-2 py-1 text-xs font-semibold text-primary-dark">#{tag} · {ils(Math.round(v / 100) * 100, loc, { symbol: false })}</span>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

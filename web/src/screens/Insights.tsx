import { useMemo, useState, type ReactNode } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { useCatalog, useMonthTx, usePeriods } from "../v2/client";
import { periodSummary } from "../v2/schema";
import { liveSet } from "../v2/view";
import {
  cagr, categoryTree, compareYears, fullYears, monthGrid, monthSeries, monthTotal, nodeValue, savingsRate, yearAggs, yearValue,
  type Mode, type Node,
} from "../v2/insights";
import { monthIdOf } from "../lib/month";
import { ils } from "../lib/money";
import { intlLocale } from "../i18n";
import { CategoryIcon, tintFor } from "../lib/categoryStyle";
import { Icon } from "../components/Icon";

const ALL = "all";

/** Long-range analysis: years, categories, seasonality. Phone: stacked; desktop: dashboard grid. */
export function Insights() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { household } = useSession();
  const hid = household?.id ?? null;
  const cat = useCatalog(hid);
  const periods = usePeriods(hid);
  const current = monthIdOf(new Date());
  const curTx = useMonthTx(hid, current);

  const [mode, setMode] = useState<Mode>("avg");
  const [scope, setScope] = useState<string>(ALL);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<number | null>(null);

  const series = useMemo(() => {
    const plan = periods.data.find((p) => p.id === current)?.plan ?? {};
    return monthSeries(periods.data, current, periodSummary(curTx.data, liveSet(cat.envelopes), plan));
  }, [periods.data, curTx.data, cat.envelopes, current]);
  const tree = useMemo(() => categoryTree(cat.groups, cat.envelopes, series, { loans: t("ins.loans"), other: t("ins.other") }),
    [cat.groups, cat.envelopes, series, t]);
  const allNodes = useMemo(() => tree.flatMap((n) => [n, ...n.children]), [tree]);
  const focus = allNodes.find((n) => n.id === focusId) ?? null;
  const aggs = useMemo(() => yearAggs(series), [series]);
  const years = aggs.map((a) => a.year);
  const full = fullYears(aggs);

  // ---------- formatting ----------
  const sh = (a: number) => ils(Math.round(a / 100) * 100, loc, { symbol: false });
  const shk = (a: number) => (Math.abs(a) >= 10_000_000
    ? `${new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(Math.round(a / 100_000))}${t("ins.k")}` : sh(a));
  const pct = (x: number, sign = false) => `${sign && x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(Math.round(x * 100))}%`;
  const monthName = (id: string, style: "short" | "long" = "long") =>
    new Date(Number(id.slice(0, 4)), Number(id.slice(5)) - 1, 1).toLocaleDateString(loc, { month: style, ...(style === "long" ? { year: "numeric" } : {}) }).replace(".", "");
  const shortMonths = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(loc, { month: "narrow" }));

  if (periods.loading || cat.loading) return <div className="panel h-64 animate-pulse" />;
  if (!series.length) return <p className="panel p-5 text-muted">{t("ins.empty")}</p>;

  // ---------- scope numbers ----------
  const inScope = scope === ALL ? series : series.filter((m) => m.id.startsWith(scope));
  const prevYear = scope === ALL ? null : String(Number(scope) - 1);
  const months = inScope.length;
  const spendTotal = inScope.reduce((a, m) => a + monthTotal(m), 0);
  const spendAvg = months ? spendTotal / months : 0;
  const incMonths = inScope.filter((m) => m.income !== null && m.income > 0);
  const incomeAvg = incMonths.length ? incMonths.reduce((a, m) => a + m.income!, 0) / incMonths.length : null;
  const rate = savingsRate(inScope);
  const prevAvg = prevYear && years.includes(prevYear) ? yearValue(series, prevYear, null, "avg") : null;

  // ---------- trend chart ----------
  type Bar = { key: string; label: string; value: number; income: number | null; ghost?: number; onTap?: () => void };
  const val = (m: (typeof series)[number]) => (focus ? nodeValue(m, focus) : monthTotal(m));
  const bars: Bar[] = scope === ALL
    ? aggs.map((a) => {
        const ms = series.filter((m) => m.id.startsWith(a.year));
        const sum = ms.reduce((x, m) => x + val(m), 0);
        const incAvg = a.incomeMonths ? a.income / a.incomeMonths : null;
        return { key: a.year, label: `’${a.year.slice(2)}`, value: mode === "avg" ? sum / ms.length : sum,
          income: focus || incAvg === null ? null : mode === "avg" ? incAvg : incAvg * a.months, onTap: () => { setScope(a.year); setPick(null); } };
      })
    : Array.from({ length: 12 }, (_, i) => {
        const id = `${scope}-${String(i + 1).padStart(2, "0")}`, pid = `${prevYear}-${String(i + 1).padStart(2, "0")}`;
        const m = series.find((x) => x.id === id), p = series.find((x) => x.id === pid);
        return { key: id, label: shortMonths[i]!, value: m ? val(m) : 0, income: !focus && m?.income ? m.income : null, ghost: p ? val(p) : undefined };
      });
  const barMax = Math.max(1, ...bars.map((b) => Math.max(b.value, b.income ?? 0, b.ghost ?? 0)));
  const picked = pick !== null ? bars[pick] : null;

  // ---------- table ----------
  const colYears = [...years].reverse(); // newest first: most relevant without scrolling on a phone
  const dYear = scope === ALL ? years[years.length - 1]! : scope;
  const dPrev = String(Number(dYear) - 1);
  const hasPrev = years.includes(dPrev);
  const rank = (n: Node) => inScope.reduce((a, m) => a + nodeValue(m, n), 0);
  const rows = tree.map((n) => ({ n, v: rank(n) })).filter((r) => r.v > 0 || years.some((y) => yearValue(series, y, r.n, "total") > 0))
    .sort((a, b) => b.v - a.v);
  const toggle = (id: string) => setOpen((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });

  // ---------- heatmap ----------
  const gridYears = colYears;
  const grid = monthGrid(series, focus, gridYears);
  const filled = grid.flat().filter((v): v is number => v !== null && v > 0);
  // 95th percentile as the top, so one extreme month doesn't wash out the rest.
  const sorted = [...filled].sort((x, y) => x - y);
  const gridMax = Math.max(1, sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 1);
  const gridMin = filled.length ? Math.min(...filled) : 0;

  // ---------- compare ----------
  const defB = full[full.length - 1] ?? years[years.length - 1]!;
  const defA = full[full.length - 2] ?? years[0]!;
  return (
    <InsightsBody
      {...{ t, loc, mode, setMode, scope, setScope, setPick, years, focus, setFocusId, sh, shk, pct, monthName, shortMonths }}
      kpis={{ spendAvg, spendTotal, months, incomeAvg, rate, prevAvg, prevYear }}
      chart={{ bars, barMax, picked, pick, setPick }}
      table={{ rows, colYears, open, toggle, dYear, dPrev, hasPrev, series }}
      heat={{ grid, gridYears, gridMax, gridMin }}
      facts={{ series, tree, aggs, full, inScope, spendTotal }}
      cmp={{ series, tree, defA, defB }}
    />
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Common = {
  t: TFunction; loc: string; mode: Mode; setMode: (m: Mode) => void;
  scope: string; setScope: (s: string) => void; setPick: (n: number | null) => void; years: string[];
  focus: Node | null; setFocusId: (id: string | null) => void;
  sh: (a: number) => string; shk: (a: number) => string; pct: (x: number, sign?: boolean) => string;
  monthName: (id: string, style?: "short" | "long") => string; shortMonths: string[];
};

function InsightsBody(p: Common & { kpis: any; chart: any; table: any; heat: any; facts: any; cmp: any }) {
  const { t, mode, setMode, scope, setScope, setPick, years, focus, setFocusId } = p;
  return (
    <div className="flex flex-col gap-3">
      {/* Controls: scope chips scroll sideways on a phone */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 lg:mx-0 lg:flex-wrap lg:px-0 [scrollbar-width:none]">
          {[ALL, ...[...years].reverse()].map((y) => (
            <button key={y} type="button" onClick={() => { setScope(y); setPick(null); }} aria-pressed={scope === y}
              className={`num h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ${scope === y ? "bg-primary text-on-primary" : "bg-white/70 text-ink"}`}>
              {y === ALL ? t("ins.all") : y}
            </button>
          ))}
        </div>
        <div role="tablist" className="flex shrink-0 self-start rounded-[12px] bg-mint p-[3px]">
          {(["avg", "total"] as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
              className={`rounded-[10px] px-3 py-[7px] text-[13px] ${mode === m ? "bg-white font-semibold text-ink" : "text-muted"}`}>
              {m === "avg" ? t("ins.perMonth") : t("ins.total")}
            </button>
          ))}
        </div>
      </div>

      <Kpis {...p} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
        <section className="panel p-4 lg:col-span-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold">{scope === ALL ? t("ins.trendYears") : t("ins.trendMonths", { year: scope })}</h2>
            {focus ? (
              <button type="button" onClick={() => setFocusId(null)} className="flex max-w-[60%] items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-xs font-semibold">
                <span className="truncate">{focus.name}</span><Icon name="close" size={14} stroke={2} />
              </button>
            ) : <span className="text-xs text-muted">{t("ins.focusAll")}</span>}
          </div>
          <TrendChart {...p} />
        </section>
        <Facts {...p} />
      </div>

      <CategoryTable {...p} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
        <Heatmap {...p} />
        <Compare {...p} />
      </div>
    </div>
  );
}

function Kpis(p: Common & { kpis: any }) {
  const { t, sh, pct, kpis: k, scope, mode } = p;
  const delta = k.prevAvg ? (k.spendAvg - k.prevAvg) / k.prevAvg : null;
  const tiles: { label: string; value: ReactNode; sub?: ReactNode }[] = [
    { label: mode === "avg" ? t("ins.kSpend") : t("ins.kSpendTotal"), value: sh(mode === "avg" ? k.spendAvg : k.spendTotal),
      sub: delta !== null ? <span className={delta > 0 ? "text-over-text" : "text-primary"}>{t("ins.vsYear", { pct: pct(delta, true), year: k.prevYear })}</span> : t("ins.months", { count: k.months }) },
    { label: t("ins.kIncome"), value: k.incomeAvg === null ? "—" : sh(k.incomeAvg), sub: k.incomeAvg === null ? t("ins.noIncome") : undefined },
    { label: t("ins.kRate"), value: k.rate === null ? "—" : pct(k.rate), sub: k.rate === null ? t("ins.noIncome") : t("ins.rateHint") },
    { label: scope === ALL ? t("ins.kAll") : t("ins.kYear", { year: scope }), value: sh(k.spendTotal), sub: t("ins.months", { count: k.months }) },
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
      {tiles.map((x) => (
        <div key={x.label} className="panel p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{x.label}</div>
          <div className="num mt-1 font-display text-[22px] font-bold leading-tight lg:text-[26px]">{x.value}</div>
          {x.sub && <div className="num mt-0.5 text-xs text-muted">{x.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function TrendChart(p: Common & { chart: any }) {
  const { t, sh, pct, scope, chart: c } = p;
  const b = c.picked;
  return (
    <>
      <div className="num mt-2 min-h-[38px] text-[13px]" aria-live="polite">
        {b ? (
          <div className="flex flex-wrap items-baseline gap-x-3">
            <b className="text-[15px]">{scope === ALL ? b.key : p.monthName(b.key)}</b>
            <span>{t("ins.spend")}: <b>{sh(b.value)}</b></span>
            {b.income !== null && <span className="text-primary">{t("ins.income")}: <b>{sh(b.income)}</b></span>}
            {b.ghost !== undefined && b.ghost > 0 && <span className="text-muted">{Number(scope) - 1}: {sh(b.ghost)} ({pct((b.value - b.ghost) / b.ghost, true)})</span>}
          </div>
        ) : <span className="text-muted">{scope === ALL ? t("ins.tapYear") : t("ins.tapMonth")}</span>}
      </div>
      <div className="mt-1 flex h-[170px] items-end gap-[3px] lg:h-[230px] lg:gap-1.5" role="img" aria-label={t("ins.trendYears")}>
        {c.bars.map((x: any, i: number) => (
          <button key={x.key} type="button"
            onMouseEnter={() => c.setPick(i)} onFocus={() => c.setPick(i)}
            onClick={() => (x.onTap && c.pick === i ? x.onTap() : c.setPick(i))}
            className={`group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end ${c.pick !== null && c.pick !== i ? "opacity-60" : ""}`}>
            <div className="relative flex w-full flex-1 items-end justify-center gap-[2px]">
              {x.ghost !== undefined && <div className="w-[38%] rounded-t-[3px] bg-ink/10" style={{ height: `${(x.ghost / c.barMax) * 100}%` }} />}
              <div className={`${x.ghost !== undefined ? "w-[38%]" : "w-[72%] max-w-[44px]"} rounded-t-[4px] ${c.pick === i ? "bg-primary-dark" : "bg-primary"}`}
                style={{ height: `${(x.value / c.barMax) * 100}%`, minHeight: x.value ? 2 : 0 }} />
              {x.income !== null && (
                <div className="pointer-events-none absolute inset-x-[8%] h-[3px] rounded-full bg-warn" style={{ bottom: `${(x.income / c.barMax) * 100}%` }} />
              )}
            </div>
            <span className="num mt-1.5 text-[10px] text-muted lg:text-[11px]">{x.label}</span>
          </button>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-primary" />{p.focus ? p.focus.name : t("ins.spend")}</span>
        {!p.focus && <span className="flex items-center gap-1.5"><span className="h-[3px] w-3 rounded-full bg-warn" />{t("ins.income")}</span>}
        {scope !== ALL && <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-ink/10" />{Number(scope) - 1}</span>}
      </div>
    </>
  );
}

function Facts(p: Common & { facts: any }) {
  const { t, sh, pct, monthName, facts: f } = p;
  const out: string[] = [];
  const first = f.full[0], last = f.full[f.full.length - 1];
  if (first && last && first !== last) {
    const g = cagr(yearValue(f.series, first, null, "avg"), yearValue(f.series, last, null, "avg"), Number(last) - Number(first));
    if (g !== null) out.push(t("ins.fGrowth", { pct: pct(g, true), from: first, to: last }));
    const moves = compareYears(f.series, f.tree, first, last);
    const up = moves.filter((m: any) => m.diff > 0)[0], down = moves.filter((m: any) => m.diff < 0)[0];
    if (up) out.push(t("ins.fUp", { name: up.node.name, amount: sh(up.diff), from: first, to: last }));
    if (down) out.push(t("ins.fDown", { name: down.node.name, amount: sh(-down.diff), from: first, to: last }));
  }
  const peak = [...f.inScope].sort((a: any, b: any) => monthTotal(b) - monthTotal(a))[0];
  if (peak) out.push(t("ins.fPeak", { month: monthName(peak.id), amount: sh(monthTotal(peak)) }));
  const top = f.tree.map((n: Node) => ({ n, v: f.inScope.reduce((a: number, m: any) => a + nodeValue(m, n), 0) })).sort((a: any, b: any) => b.v - a.v)[0];
  if (top && f.spendTotal) out.push(t("ins.fTop", { name: top.n.name, pct: pct(top.v / f.spendTotal) }));
  const withInc = f.series.filter((m: any) => m.income !== null && m.income > 0).slice(-12);
  const r = savingsRate(withInc);
  if (r !== null) out.push(t("ins.fRate", { pct: pct(r), count: withInc.length }));
  return (
    <section className="panel p-4 lg:col-span-4">
      <h2 className="text-[15px] font-bold">{t("ins.facts")}</h2>
      <ul className="mt-2 flex flex-col divide-y divide-ink/5">
        {out.map((x) => <li key={x} className="num py-2.5 text-[13px] leading-snug">{x}</li>)}
      </ul>
    </section>
  );
}

function CategoryTable(p: Common & { table: any }) {
  const { t, shk, pct, mode, scope, setScope, focus, setFocusId, table: tb } = p;
  const cell = (n: Node, y: string) => yearValue(tb.series, y, n, mode);
  const Row = ({ n, depth }: { n: Node; depth: number }) => {
    const vals: number[] = tb.colYears.map((y: string) => cell(n, y));
    const max = Math.max(1, ...vals);
    const a = yearValue(tb.series, tb.dPrev, n, "avg"), b = yearValue(tb.series, tb.dYear, n, "avg");
    const d = tb.hasPrev && a > 0 ? (b - a) / a : null;
    const isOpen = tb.open.has(n.id);
    const sel = focus?.id === n.id;
    const tint = tintFor(n.color);
    return (
      <tr className={`group border-t border-ink/5 ${sel ? "bg-mint/70" : ""}`}>
        <th scope="row" className={`sticky start-0 z-[1] max-w-[46vw] p-0 text-start font-normal lg:max-w-none ${sel ? "bg-mint" : "bg-[#fbfaf7]"}`}>
          <div className="flex items-center gap-1.5 py-2 pe-2" style={{ paddingInlineStart: depth ? 30 : 6 }}>
            {depth === 0 && n.children.length > 0 ? (
              <button type="button" onClick={() => tb.toggle(n.id)} aria-expanded={isOpen} aria-label={t("ins.expand", { name: n.name })}
                className="grid size-6 shrink-0 place-items-center rounded-md text-muted hover:bg-ink/5">
                <Icon name="chevron" size={15} stroke={2} className={`transition-transform ${isOpen ? "rotate-90" : "rtl:rotate-180"}`} />
              </button>
            ) : depth === 0 ? <span className="w-6 shrink-0" /> : null}
            <button type="button" onClick={() => setFocusId(sel ? null : n.id)} className="flex min-w-0 items-center gap-2 text-start">
              {depth === 0 && <CategoryIcon icon={n.icon} color={n.color} size={26} />}
              <span className={`truncate text-[13px] ${depth ? "text-muted" : "font-semibold"} ${n.hidden ? "italic" : ""}`}>{n.name}</span>
            </button>
          </div>
        </th>
        <td className="num whitespace-nowrap px-2 text-end text-xs">
          {d === null ? <span className="text-muted">—</span> : <span className={d > 0.05 ? "font-semibold text-over-text" : d < -0.05 ? "font-semibold text-primary" : "text-muted"}>{pct(d, true)}</span>}
        </td>
        {tb.colYears.map((y: string, i: number) => {
          const v = vals[i]!;
          return (
            <td key={y} className={`num whitespace-nowrap px-2 py-2 text-end text-[13px] ${y === scope ? "outline outline-1 -outline-offset-1 outline-primary/40" : ""}`}
              style={{ background: v ? `color-mix(in srgb, ${tint.solid} ${Math.round((v / max) * 30)}%, transparent)` : undefined }}>
              {v ? shk(v) : <span className="text-muted/50">·</span>}
            </td>
          );
        })}
      </tr>
    );
  };
  return (
    <section className="panel overflow-hidden p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 pt-4">
        <h2 className="text-[15px] font-bold">{t("ins.table")}</h2>
        <span className="text-xs text-muted">{mode === "avg" ? t("ins.tableAvg") : t("ins.tableTotal")} · {t("ins.tableHint")}</span>
      </div>
      <div className="mt-2 max-h-[70vh] overflow-auto overscroll-x-contain">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-[2] bg-[#fbfaf7]">
            <tr className="text-[11px] font-semibold text-muted">
              <th scope="col" className="sticky start-0 z-[3] bg-[#fbfaf7] px-3 py-2 text-start">{t("ins.category")}</th>
              <th scope="col" className="num whitespace-nowrap px-2 py-2 text-end">{tb.hasPrev ? `${tb.dYear.slice(2)}/${tb.dPrev.slice(2)}` : "Δ"}</th>
              {tb.colYears.map((y: string) => (
                <th key={y} scope="col" className="px-0 py-0 text-end">
                  <button type="button" onClick={() => setScope(y === scope ? ALL : y)}
                    className={`num w-full px-2 py-2 text-end ${y === scope ? "text-primary underline" : ""}`}>{y}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tb.rows.map(({ n }: { n: Node }) => (
              <RowGroup key={n.id} n={n} open={tb.open.has(n.id)} Row={Row} series={tb.series} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RowGroup({ n, open, Row, series }: { n: Node; open: boolean; Row: (x: { n: Node; depth: number }) => ReactNode; series: any[] }) {
  const kids = open ? n.children.filter((c) => series.some((m) => nodeValue(m, c) > 0))
    .sort((a, b) => series.reduce((s, m) => s + nodeValue(m, b), 0) - series.reduce((s, m) => s + nodeValue(m, a), 0)) : [];
  return <>{Row({ n, depth: 0 })}{kids.map((c) => <Row key={c.id} n={c} depth={1} />)}</>;
}

function Heatmap(p: Common & { heat: any }) {
  const { t, sh, focus, shortMonths, monthName, heat: h } = p;
  const [hover, setHover] = useState<string | null>(null);
  const v = (yi: number, mi: number) => h.grid[yi][mi] as number | null;
  const hoverVal = hover ? (() => { const [y, m] = hover.split("-"); return v(h.gridYears.indexOf(y!), Number(m) - 1); })() : null;
  const tint = focus ? tintFor(focus.color).solid : "#3d7a5f";
  // Scale between the cheapest and the dearest month so differences show, not just the outliers.
  const shade = (x: number) => (x <= 0 ? 6 : 12 + Math.round(Math.min(1, (x - h.gridMin) / Math.max(1, h.gridMax - h.gridMin)) * 80));
  const compact = (x: number) => new Intl.NumberFormat(p.loc, { maximumFractionDigits: x < 1_000_000 ? 1 : 0 }).format(x / 100_000);
  return (
    <section className="panel p-4 lg:col-span-7">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold">{t("ins.heat")}</h2>
        <span className="truncate text-xs text-muted">{focus ? focus.name : t("ins.focusAll")}<span className="hidden xl:inline"> · {t("ins.inK")}</span></span>
      </div>
      <div className="num mt-1 min-h-5 text-[13px]">{hover ? <><b>{monthName(hover)}</b>: {hoverVal === null ? "—" : sh(hoverVal)}</> : <span className="text-muted">{t("ins.heatHint")}</span>}</div>
      <div className="mt-2 grid gap-[3px]" style={{ gridTemplateColumns: `2.4rem repeat(12, minmax(0, 1fr))` }}>
        <span />
        {shortMonths.map((m, i) => <span key={i} className="text-center text-[10px] text-muted">{m}</span>)}
        {h.gridYears.map((y: string, yi: number) => (
          <div key={y} className="contents">
            <span className="num self-center text-[11px] text-muted">{y}</span>
            {shortMonths.map((_, mi) => {
              const x = v(yi, mi), id = `${y}-${String(mi + 1).padStart(2, "0")}`;
              return (
                <button key={mi} type="button" onMouseEnter={() => setHover(id)} onFocus={() => setHover(id)} onClick={() => setHover(id)}
                  aria-label={`${id}: ${x === null ? "—" : sh(x)}`}
                  className={`num grid aspect-[1.35] place-items-center rounded-[4px] text-[10px] font-semibold ${hover === id ? "ring-2 ring-ink/60" : ""}`}
                  style={{ background: x === null ? "rgb(28 42 36 / 0.04)" : `color-mix(in srgb, ${tint} ${shade(x)}%, white)`, color: x !== null && shade(x) > 55 ? "white" : undefined }}>
                  {x !== null && x > 0 && <span className="hidden xl:inline">{compact(x)}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function Compare(p: Common & { cmp: any }) {
  const { t, sh, pct, years, cmp: c } = p;
  const [a, setA] = useState<string>(c.defA);
  const [b, setB] = useState<string>(c.defB);
  const [all, setAll] = useState(false);
  const rows = compareYears(c.series, c.tree, a, b);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.diff)));
  const sel = (v: string, set: (x: string) => void, label: string) => (
    <select value={v} onChange={(e) => set(e.target.value)} aria-label={label}
      className="num h-9 rounded-[10px] border border-ink/10 bg-white px-2 text-[13px] font-semibold">
      {years.map((y) => <option key={y} value={y}>{y}</option>)}
    </select>
  );
  const totalA = yearValue(c.series, a, null, "avg"), totalB = yearValue(c.series, b, null, "avg");
  return (
    <section className="panel p-4 lg:col-span-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold">{t("ins.compare")}</h2>
        <div className="flex items-center gap-1.5 text-muted">{sel(a, setA, "A")}<span>→</span>{sel(b, setB, "B")}</div>
      </div>
      <p className="num mt-2 text-[13px]">
        {t("ins.cmpTotal", { a: sh(totalA), b: sh(totalB) })}{" "}
        {totalA > 0 && <b className={totalB > totalA ? "text-over-text" : "text-primary"}>{pct((totalB - totalA) / totalA, true)}</b>}
      </p>
      <ul className="mt-2 flex flex-col">
        {(all ? rows : rows.slice(0, 8)).map((r) => (
          <li key={r.node.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_4.2rem] items-center gap-2 py-1.5">
            <div className="min-w-0">
              <div className="truncate text-[13px]">{r.node.name}</div>
              <div className="num text-[11px] text-muted">{sh(r.a)} → {sh(r.b)}</div>
            </div>
            <div className="relative h-5">
              <div className="absolute inset-y-0 start-1/2 w-px bg-ink/15" />
              <div className={`absolute inset-y-1 rounded-[3px] ${r.diff > 0 ? "start-1/2 bg-over/70" : "end-1/2 bg-primary/70"}`}
                style={{ width: `${(Math.abs(r.diff) / max) * 50}%` }} />
            </div>
            <span className={`num text-end text-[12px] font-semibold ${r.diff > 0 ? "text-over-text" : "text-primary"}`}>
              {r.diff > 0 ? "+" : "−"}{sh(Math.abs(r.diff))}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 text-[13px] font-semibold text-primary">{all ? t("ins.less") : t("ins.more", { count: rows.length - 8 })}</button>
      )}
      <p className="mt-2 text-[11px] text-muted">{t("ins.cmpHint")}</p>
    </section>
  );
}

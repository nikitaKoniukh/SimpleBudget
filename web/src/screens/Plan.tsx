import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import {
  addEnvelope, addGroup, createPeriod, setPlanAmount, useCatalog, useMonthTx, usePeriod, usePeriods,
  type Envelope, type Group,
} from "../v2/client";
import { liveSet, totals } from "../v2/view";
import { monthLabel } from "../lib/month";
import { ils, parseAmount } from "../lib/money";
import { intlLocale } from "../i18n";
import { useMonthParam } from "../lib/useMonthParam";
import { MonthHeader } from "../components/MonthHeader";
import type { GroupKind } from "../v2/schema";

const KIND_ORDER: GroupKind[] = ["monthly", "spend", "savings"];
const PALETTE = ["#81c784", "#4db6ac", "#ffb74d", "#ce93d8", "#90caf9", "#e57373", "#a5d6a7", "#ffcc80", "#b0bec5"];
const toInput = (agorot: number | undefined) => (agorot ? String(agorot / 100).replace(".", ",") : "");

function AmountInput({ value, onCommit, label }: { value?: number; onCommit: (agorot: number) => void; label: string }) {
  const [text, setText] = useState(toInput(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(toInput(value)); }, [value, focused]);
  const commit = () => {
    setFocused(false);
    const next = text.trim() === "" ? 0 : parseAmount(text);
    if (next !== null && next !== (value ?? 0)) onCommit(next);
    else setText(toInput(value));
  };
  return (
    <label>
      <span className="sr-only">{label}</span>
      <input value={text} inputMode="decimal" placeholder="0"
        onFocus={() => setFocused(true)} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))}
        onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="num h-9 w-[92px] rounded-[10px] border border-ink/12 bg-white px-2.5 text-end text-sm outline-none focus:border-[1.5px] focus:border-primary" />
    </label>
  );
}

function InlineAdd({ label, onAdd, children }: { label: string; onAdd: (name: string) => void; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="h-10 text-start text-[13px] font-semibold text-primary">{label}</button>;
  }
  const submit = () => { if (name.trim()) { onAdd(name); setName(""); setOpen(false); } };
  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      <label className="min-w-[140px] flex-1">
        <span className="sr-only">{t("plan.name")}</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("plan.name")}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setOpen(false); }}
          className="h-10 w-full rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-primary" />
      </label>
      {children}
      <button type="button" onClick={submit} className="h-10 rounded-[12px] bg-primary px-3.5 text-sm font-semibold text-on-primary">{t("plan.add")}</button>
      <button type="button" onClick={() => setOpen(false)} className="h-10 px-2 text-sm text-muted">{t("plan.cancel")}</button>
    </div>
  );
}

export function Plan() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const { household } = useSession();
  const hid = household?.id ?? null;
  const [monthId, setMonthId] = useMonthParam();
  const cat = useCatalog(hid);
  const period = usePeriod(hid, monthId);
  const periods = usePeriods(hid);
  const txs = useMonthTx(hid, monthId);
  const [newKind, setNewKind] = useState<GroupKind>("spend");

  const previous = periods.data.filter((p) => p.id < monthId);
  const copySource = previous.find((p) => Object.keys(p.plan).length > 0);
  const live = liveSet(cat.envelopes);
  const plan = period.data?.plan ?? {};
  const planned = Object.entries(plan).reduce((a, [id, l]) => a + (live.has(id) ? l.amount : 0), 0);
  const income = totals(txs.data, cat.envelopes).income || previous[0]?.summary?.income || 0;
  const free = income - planned;

  const hints = useMemo(() => {
    const last = previous[0]?.summary?.byEnvelope ?? {};
    const three = previous.slice(0, 3).filter((p) => p.summary);
    const out = new Map<string, { last?: number; avg?: number }>();
    for (const e of cat.envelopes) {
      const val = (p?: { spent: number; saved: number }) => (p ? p.spent + p.saved : 0);
      const l = last[e.id] ? val(last[e.id]) : undefined;
      const avg = three.length ? Math.round(three.reduce((a, p) => a + val(p.summary!.byEnvelope[e.id]), 0) / three.length) : undefined;
      out.set(e.id, { last: l, avg });
    }
    return out;
  }, [previous, cat.envelopes]);

  const groups = [...cat.groups.filter((g) => !g.archived)]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.order - b.order);
  const envsOf = (g: Group): Envelope[] => cat.envelopes.filter((e) => e.groupId === g.id && !e.archived);

  if (!hid) return null;

  return (
    <div className="flex flex-col gap-3">
      <MonthHeader monthId={monthId} setMonthId={setMonthId} title={t("plan.title")} />

      {period.loading || cat.loading ? (
        <p className="panel p-5 text-muted">{t("loading")}</p>
      ) : !period.data ? (
        <section className="panel flex flex-col gap-3 p-5">
          <p className="font-semibold">{t("plan.noPlan")}</p>
          <div className="flex flex-wrap gap-2">
            {copySource && (
              <button type="button" onClick={() => void createPeriod(hid, monthId, copySource.plan)}
                className="h-11 rounded-[14px] bg-primary px-4 text-sm font-semibold text-on-primary">
                {t("plan.copyFrom", { month: monthLabel(copySource.id, loc) })}
              </button>
            )}
            <button type="button" onClick={() => void createPeriod(hid, monthId, {})}
              className="h-11 rounded-[14px] bg-mint px-4 text-sm font-semibold text-ink">{t("plan.empty")}</button>
          </div>
        </section>
      ) : (
        <>
          <section className="panel flex flex-col gap-2.5 p-4 lg:sticky lg:top-4 lg:z-10">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-medium text-muted">{t("plan.allocated")}</span>
              <span className="num text-[15px]"><b className="font-bold">{ils(planned, loc)}</b> <span className="text-muted">{t("plan.of", { amount: ils(income, loc) })}</span></span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-[5px] bg-mint">
              <div className={free < 0 ? "h-full bg-over" : "h-full bg-primary"} style={{ width: `${income > 0 ? Math.min(100, (planned / income) * 100) : 0}%` }} />
            </div>
            <div className={`num text-end text-[13px] font-bold ${free < 0 ? "text-over-text" : "text-primary"}`}>
              {free < 0 ? t("plan.overPlan", { amount: ils(-free, loc) }) : t("plan.free", { amount: ils(free, loc) })}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
            {groups.map((g) => {
              const envs = envsOf(g);
              const sum = envs.reduce((a, e) => a + (plan[e.id]?.amount ?? 0), 0);
              return (
                <section key={g.id} className="panel px-3.5 pb-1 pt-1">
                  <div className="flex items-center gap-2.5 pb-1.5 pt-2.5">
                    <span className="size-7 shrink-0 rounded-full" style={{ background: g.color }} />
                    <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold">{g.name}</h2>
                    <span className="rounded-[8px] bg-mint px-2 py-0.5 text-[11px] font-semibold">{t(`plan.kind_${g.kind}`)}</span>
                    <span className="num text-sm font-bold">{ils(sum, loc, { symbol: false })}</span>
                  </div>
                  {envs.map((e) => {
                    const h = hints.get(e.id);
                    return (
                      <div key={e.id} className="flex items-center gap-2.5 py-1.5 ps-[38px]">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm">{plan[e.id]?.name || e.name}</div>
                          {(h?.last !== undefined || h?.avg) ? (
                            <div className="num text-[11px] leading-snug text-muted">
                              {[h.last !== undefined ? t("plan.lastMonth", { amount: ils(h.last, loc) }) : null,
                                h.avg ? t("plan.avg3", { amount: ils(h.avg, loc) }) : null].filter(Boolean).join(" · ")}
                            </div>
                          ) : null}
                        </div>
                        <AmountInput value={plan[e.id]?.amount} label={e.name}
                          onCommit={(a) => void setPlanAmount(hid, monthId, e.id, a)} />
                      </div>
                    );
                  })}
                  <div className="ps-[38px]">
                    <InlineAdd label={t("plan.addEnvelope")} onAdd={(name) => void addEnvelope(hid, g.id, name, envs.length)} />
                  </div>
                </section>
              );
            })}
          </div>

          <section className="panel px-4 py-1">
            <InlineAdd label={t("plan.addGroup")}
              onAdd={(name) => void addGroup(hid, name, newKind, PALETTE[groups.length % PALETTE.length]!, groups.length)}>
              <select value={newKind} onChange={(e) => setNewKind(e.target.value as GroupKind)} aria-label={t("plan.kind_spend")}
                className="h-10 rounded-[12px] border border-ink/15 bg-white px-2 text-sm">
                {KIND_ORDER.map((k) => <option key={k} value={k}>{t(`plan.kind_${k}`)}</option>)}
              </select>
            </InlineAdd>
          </section>
        </>
      )}
    </div>
  );
}

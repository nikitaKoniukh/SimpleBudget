import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DatePick, isoDay } from "../components/DatePick";
import { useSession } from "../data/session";
import { addTx, updateTx, useCatalog, useMonthTx, usePeriod, useTx, type Envelope, updateLinkedAmount } from "../v2/client";
import { recentEnvelopes } from "../v2/view";
import { monthIdOf } from "../lib/month";
import { ils, parseAmount } from "../lib/money";
import { MEMBER_COLORS } from "../lib/names";
import { CategoryIcon } from "../lib/categoryStyle";
import { intlLocale } from "../i18n";
import { SHARED, type TxType } from "../v2/schema";

type Kind = Extract<TxType, "expense" | "income" | "deposit">;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"] as const;

// On phones our own keypad replaces the system keyboard, which would cover the sheet.
const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;


export function QuickAdd() {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const navigate = useNavigate();
  // Opened from a link inside the app → go back; opened directly (PWA shortcut) → Home.
  const close = () => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/", { replace: true }));
  const { household, firebaseUser, memberName } = useSession();
  const hid = household?.id ?? null;
  const today = new Date();
  const cat = useCatalog(hid);
  const monthTx = useMonthTx(hid, monthIdOf(today));
  const period = usePeriod(hid, monthIdOf(today));

  const [params] = useSearchParams();
  const presetKind = params.get("kind");
  const presetEnv = params.get("env");
  const editId = params.get("edit");
  const editing = useTx(editId ? hid : null, editId);
  const [kind, setKind] = useState<Kind>(presetKind === "deposit" || presetKind === "income" ? presetKind : "expense");
  const [amount, setAmount] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [member, setMember] = useState<string>(firebaseUser?.uid ?? SHARED);
  // Opened while looking at another month → default to that month (its last day), not today.
  const viewed = params.get("m");
  const [day, setDay] = useState(() => {
    if (!viewed || !/^\d{4}-\d{2}$/.test(viewed) || viewed >= monthIdOf(today)) return isoDay(today);
    const [vy, vm] = viewed.split("-").map(Number);
    return isoDay(new Date(vy!, vm!, 0));
  });
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [prefilled, setPrefilled] = useState(false);
  const fixedType = editing.data && !["expense", "income", "deposit"].includes(editing.data.type) ? editing.data.type : null;

  // Editing: fill the form once from the stored transaction.
  useEffect(() => {
    const x = editing.data;
    if (!x || prefilled) return;
    if (x.type === "expense" || x.type === "income" || x.type === "deposit") setKind(x.type);
    setAmount(String(x.amount / 100).replace(".", ","));
    setMember(x.memberId);
    setDay(isoDay(x.date));
    setNote(x.note ? `${x.note}${x.tags.filter((tg) => !x.note!.toLowerCase().includes(`#${tg}`)).map((tg) => ` #${tg}`).join("")}` : x.tags.map((tg) => `#${tg}`).join(" "));
    setPrefilled(true);
  }, [editing.data, prefilled]);

  const agorot = parseAmount(amount);
  type Opt = { id: string; name: string; color?: string; icon?: string; group?: string; groupOrder?: number; order?: number };
  const options: Opt[] = useMemo(() => {
    if (kind === "income") return cat.sources.filter((s) => !s.archived).map((s) => ({ id: s.id, name: s.name, color: "#5f9c7f", icon: "cash" }));
    const grp = new Map(cat.groups.map((g) => [g.id, g]));
    return recentEnvelopes(monthTx.data, cat.envelopes, kind, cat.groups)
      .map((e: Envelope) => { const g = grp.get(e.groupId); return { id: e.id, name: e.name, color: g?.color, icon: g?.icon, group: g?.name, groupOrder: g?.order, order: e.order }; });
  }, [kind, cat, monthTx.data]);
  // Search: matches the subcategory or its category, ignoring case and ё/е.
  const [query, setQuery] = useState("");
  const norm = (x: string) => x.toLocaleLowerCase().replace(/ё/g, "е").trim();
  const found = useMemo(() => {
    const q = norm(query);
    const list = options.filter((o) => !q || norm(o.name).includes(q) || norm(o.group ?? "").includes(q));
    // Exact/prefix name matches first, then category order as in the Budget tab.
    return list.sort((a, b) => {
      const pa = q && norm(a.name).startsWith(q) ? 0 : 1, pb = q && norm(b.name).startsWith(q) ? 0 : 1;
      return pa - pb || (a.groupOrder ?? 0) - (b.groupOrder ?? 0) || (a.order ?? 0) - (b.order ?? 0);
    });
  }, [options, query]);
  const pick = (id: string) => { setTarget(id); setError(null); setShowAll(false); setQuery(""); };

  // Pick the most used one so a typical entry is: amount → save.
  useEffect(() => {
    const want = editing.data && prefilled ? (editing.data.envelopeId ?? editing.data.sourceId ?? null) : presetEnv;
    setTarget(want && options.some((o) => o.id === want) ? want : options[0]?.id ?? null);
  }, [kind, options.length, prefilled]); // eslint-disable-line react-hooks/exhaustive-deps

  const recentTags = useMemo(() => {
    const c = new Map<string, number>();
    for (const x of monthTx.data) for (const tag of x.tags) c.set(tag, (c.get(tag) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tag]) => tag);
  }, [monthTx.data]);

  const leftInTarget = useMemo(() => {
    if (kind !== "expense" || !target) return null;
    const planned = period.data?.plan[target]?.amount;
    if (!planned) return null;
    const spent = monthTx.data.filter((x) => x.type === "expense" && x.envelopeId === target).reduce((a, x) => a + x.amount, 0);
    return planned - spent - (agorot ?? 0);
  }, [kind, target, period.data, monthTx.data, agorot]);

  const press = (k: (typeof KEYS)[number]) => {
    setError(null);
    setAmount((a) => {
      if (k === "⌫") return a.slice(0, -1);
      if (k === ",") return a.includes(",") ? a : (a || "0") + ",";
      const [, dec] = a.split(",");
      if (dec !== undefined && dec.length >= 2) return a;
      if (a.replace(",", "").length >= 9) return a;
      return a === "0" ? k : a + k;
    });
  };

  const save = () => {
    if (!agorot) return setError(t("add2.needAmount"));
    if (!target && !fixedType) return setError(t("add2.needCategory"));
    if (!hid || !firebaseUser) return;
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    const now = new Date();
    const date = new Date(y, m - 1, d, now.getHours(), now.getMinutes());
    const tx = fixedType && editing.data
      ? { type: fixedType, amount: agorot, date, memberId: member, note, envelopeId: editing.data.envelopeId, debtId: editing.data.debtId }
      : { type: kind, amount: agorot, date, memberId: member, note, ...(kind === "income" ? { sourceId: target! } : { envelopeId: target! }) };
    // Not awaited: the write lands in the offline cache at once and syncs when online.
    if (editId && editing.data) {
      const keepTime = editing.data.date;
      tx.date = new Date(y, m - 1, d, keepTime.getHours(), keepTime.getMinutes());
      void updateTx(hid, editId, tx);
      // A withdrawal credited as income: change both halves together (legacy pairs pass ?pair=).
      const partner = editing.data.linkedTx ?? params.get("pair");
      if (partner) void updateLinkedAmount(hid, partner, agorot, tx.date);
    } else void addTx(hid, firebaseUser.uid, tx);
    close();
  };

  // Most used first; a category picked through search joins the row so the choice stays visible.
  const top = options.slice(0, 7);
  const picked = target && !top.some((o) => o.id === target) ? options.find((o) => o.id === target) : undefined;
  const visible = picked ? [picked, ...top.slice(0, 6)] : top;
  const members = [...(household?.memberIds ?? []), SHARED];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 lg:items-center" role="dialog" aria-modal="true" aria-label={t("add")}
      onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className="flex max-h-[96dvh] w-full max-w-[480px] flex-col gap-3.5 overflow-y-auto rounded-t-[24px] bg-surface px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2.5 lg:rounded-[24px] lg:pt-5">
        <div className="mx-auto h-[5px] w-10 rounded-full bg-ink/20 lg:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div role="tablist" className={`flex rounded-[12px] bg-mint p-[3px] ${fixedType ? "hidden" : ""}`}>
            {(["expense", "income", "deposit"] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setShowAll(false); }}
                className={`rounded-[10px] px-3.5 py-2 text-[13px] ${kind === k ? "bg-white font-semibold text-ink" : "text-muted"}`}>
                {t(`add2.${k}`)}
              </button>
            ))}
          </div>
          <button type="button" aria-label={t("add2.close")} onClick={() => close()}
            className="grid size-11 place-items-center rounded-full bg-mint text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="text-center">
          <label className="block">
            <span className="sr-only">{t("add2.expense")}</span>
            <input value={amount} onChange={(e) => { setError(null); setAmount(e.target.value.replace(/[^\d.,]/g, "").replace(".", ",")); }}
              inputMode={coarse ? "none" : "decimal"} placeholder="0" autoFocus={!coarse}
              className="num w-full bg-transparent text-center font-display text-[52px] font-bold leading-none tracking-[-1.5px] text-ink outline-none placeholder:text-ink/25 focus-visible:outline-none"
              onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
          </label>
          <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
            {leftInTarget !== null && (
              <span className={`num rounded-[8px] px-2.5 py-1.5 text-xs font-semibold ${leftInTarget < 0 ? "bg-over/15 text-over-text" : "bg-mint"}`}>
                {t("add2.left", { name: options.find((o) => o.id === target)?.name ?? "", amount: ils(leftInTarget, loc) })}
              </span>
            )}
          </div>
        </div>

        <div className={fixedType ? "hidden" : ""}>
          <div className="mb-2 text-xs font-semibold text-muted">
            {kind === "income" ? t("add2.source") : kind === "deposit" ? t("add2.pot") : t("add2.category")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visible.map((o) => (
              <button key={o.id} type="button" aria-pressed={target === o.id} onClick={() => { setTarget(o.id); setError(null); }}
                className={`flex items-center gap-1.5 rounded-[12px] px-2.5 py-[7px] text-[13px] ${target === o.id ? "border-[1.5px] border-primary bg-white font-semibold" : "border border-ink/10 bg-white/70"}`}>
                <CategoryIcon icon={o.icon} color={o.color} size={22} />{o.name}
              </button>
            ))}
            {options.length > 7 && (
              <button type="button" onClick={() => { setShowAll((v) => !v); setQuery(""); }} aria-expanded={showAll}
                className={`flex items-center gap-1.5 rounded-[12px] px-2.5 py-[7px] text-[13px] ${showAll ? "bg-primary font-semibold text-on-primary" : "border border-dashed border-ink/25 text-muted"}`}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                {showAll ? t("add2.fewer") : t("add2.findAll", { count: options.length })}
              </button>
            )}
          </div>
          {showAll && (
            <div className="mt-2 rounded-[16px] border border-ink/10 bg-white p-2">
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} type="search" enterKeyHint="done"
                placeholder={kind === "income" ? t("add2.searchSource") : t("add2.searchCategory")} aria-label={t("add2.searchCategory")}
                onKeyDown={(e) => { if (e.key === "Enter" && found[0]) { e.preventDefault(); pick(found[0].id); } if (e.key === "Escape") setShowAll(false); }}
                className="h-11 w-full rounded-[12px] bg-mint/60 px-3.5 text-[15px] outline-none focus:ring-2 focus:ring-primary/40" />
              <ul className="mt-1 max-h-[42vh] overflow-y-auto overscroll-contain" role="listbox" aria-label={t("add2.category")}>
                {found.map((o, i) => (
                  <li key={o.id}>
                    {o.group && !query && found[i - 1]?.group !== o.group && (
                      <div className="px-2 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{o.group}</div>
                    )}
                    <button type="button" role="option" aria-selected={target === o.id} onClick={() => pick(o.id)}
                      className={`flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-start text-[14px] ${target === o.id ? "bg-mint font-semibold" : "hover:bg-mint/50"}`}>
                      <CategoryIcon icon={o.icon} color={o.color} size={26} />
                      <span className="min-w-0 flex-1 truncate">{o.name}</span>
                      {query && o.group && <span className="shrink-0 text-xs text-muted">{o.group}</span>}
                    </button>
                  </li>
                ))}
                {!found.length && <li className="px-2 py-3 text-sm text-muted">{t("add2.nothingFound")}</li>}
              </ul>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-muted">{t("add2.date")}</div>
          <DatePick value={day} onChange={setDay} />
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-muted">{t("add2.who")}</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("add2.who")}>
            {members.map((uid, i) => (
              <button key={uid} type="button" role="radio" aria-checked={member === uid} onClick={() => setMember(uid)}
                className={`flex items-center gap-1.5 rounded-[12px] px-3 py-[7px] text-[13px] ${member === uid ? "bg-primary font-semibold text-on-primary" : "bg-mint text-muted"}`}>
                {uid !== SHARED && <span className="size-2.5 rounded-full" style={{ background: MEMBER_COLORS[i % MEMBER_COLORS.length] }} />}
                {uid === SHARED ? t("add2.shared") : memberName(uid, uid === firebaseUser?.uid ? firebaseUser.displayName ?? "" : "")}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {recentTags.filter((tag) => !note.toLowerCase().includes(`#${tag}`)).map((tag) => (
            <button key={tag} type="button" onClick={() => setNote((n) => `${n.trim()} #${tag}`.trim())}
              className="rounded-[8px] bg-primary/12 px-2 py-1 text-[13px] font-semibold text-primary-dark">#{tag}</button>
          ))}
          <label className="min-w-[160px] flex-1">
            <span className="sr-only">{t("add2.note")}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("add2.note")} maxLength={500}
              onKeyDown={(e) => { if (e.key === "Enter") save(); }}
              className="h-10 w-full rounded-[14px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-primary" />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5 lg:hidden">
          {KEYS.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} aria-label={k === "⌫" ? t("add2.erase") : k}
              className="num grid h-12 place-items-center rounded-[14px] bg-white/80 text-[22px] font-medium text-ink active:bg-mint">
              {k === "⌫" ? (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rtl:-scale-x-100">
                  <path d="M21 5H9l-6 7 6 7h12zM18 9l-6 6M12 9l6 6" />
                </svg>
              ) : k}
            </button>
          ))}
        </div>

        {error && <p role="alert" className="text-center text-sm font-semibold text-over-text">{error}</p>}
        <button type="button" onClick={save}
          className="h-[54px] shrink-0 rounded-[16px] bg-primary text-base font-bold text-on-primary disabled:opacity-60">
          {editId ? t("add2.update") : t(`add2.save_${kind}`)}{agorot ? ` · ${ils(agorot, loc)}` : ""}
        </button>
      </div>
    </div>
  );
}

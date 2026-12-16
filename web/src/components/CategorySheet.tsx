import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  deleteEnvelope, mergeEnvelope, setEnvelopeRecurring, setGroupArchived, updateEnvelope, updateGroupLook, type Envelope, type Group,
} from "../v2/client";
import { CATEGORY_ICONS, CategoryIcon, TINTS, tintFor } from "../lib/categoryStyle";
import { parseAmount } from "../lib/money";

export type SheetTarget = { kind: "group"; group: Group } | { kind: "envelope"; env: Envelope };

const input = "h-11 w-full rounded-[12px] border border-ink/15 bg-white px-3 text-sm outline-none focus:border-[1.5px] focus:border-primary";

/** Bottom sheet to edit a category (name, icon, colour) or a subcategory (name, move, merge, delete). */
export function CategorySheet({ hid, target, groups, envelopes, onClose, planAmount }: {
  hid: string; target: SheetTarget; groups: Group[]; envelopes: Envelope[]; onClose: () => void; planAmount?: number;
}) {
  const { t } = useTranslation();
  const g = target.kind === "group" ? target.group : null;
  const e = target.kind === "envelope" ? target.env : null;
  const [name, setName] = useState(g?.name ?? e?.name ?? "");
  const [icon, setIcon] = useState(g?.icon ?? "category");
  const [color, setColor] = useState(tintFor(g?.color).solid);
  const [groupId, setGroupId] = useState(e?.groupId ?? "");
  const [mergeTo, setMergeTo] = useState("");
  const [armed, setArmed] = useState<"merge" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Monthly payment on a fixed day, posted automatically (spending subcategories only).
  const [recOn, setRecOn] = useState(!!e?.recurring);
  const [recDay, setRecDay] = useState(String(e?.recurring?.day ?? new Date().getDate()));
  const [recAmount, setRecAmount] = useState(() => {
    const a = e?.recurring?.amount ?? planAmount;
    return a ? String(a / 100).replace(".", ",") : "";
  });
  const isSpend = e ? groups.find((x) => x.id === e.groupId)?.kind !== "savings" : false;

  const save = () => {
    if (!name.trim()) return;
    if (g) void updateGroupLook(hid, g.id, { name: name.trim(), icon, color });
    if (e) {
      const amount = parseAmount(recAmount), day = Number(recDay);
      if (recOn && (!amount || !(day >= 1 && day <= 31))) { setNote(t("catx.recInvalid")); return; }
      void updateEnvelope(hid, e.id, { name: name.trim(), groupId });
      if (recOn) void setEnvelopeRecurring(hid, e, { day, amount: amount! });
      else if (e.recurring) void setEnvelopeRecurring(hid, e, null);
    }
    onClose();
  };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); onClose(); } catch { setNote(t("catx.failed")); } finally { setBusy(false); } };

  // Same-kind subcategories are the merge candidates (a duplicate lives next to its twin).
  const kindOf = new Map(groups.map((x) => [x.id, x.kind]));
  const candidates = e ? envelopes.filter((x) => x.id !== e.id && !x.archived && kindOf.get(x.groupId) === kindOf.get(e.groupId)) : [];
  const groupName = new Map(groups.map((x) => [x.id, x.name]));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 lg:items-center" role="dialog" aria-modal="true" aria-label={name || t("catx.title")}
      onKeyDown={(ev) => { if (ev.key === "Escape") onClose(); }}>
      <div className="flex max-h-[92dvh] w-full max-w-[460px] flex-col gap-3.5 overflow-y-auto rounded-t-[24px] bg-surface p-5 pb-[calc(20px+env(safe-area-inset-bottom))] lg:rounded-[24px]">
        <div className="flex items-center gap-3">
          {g ? <CategoryIcon icon={icon} color={color} size={44} /> : null}
          <h2 className="text-base font-bold">{g ? t("catx.category") : t("catx.subcategory")}</h2>
        </div>

        <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("mng.name")}</span>
          <input autoFocus value={name} onChange={(ev) => setName(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") save(); }} className={input} /></label>

        {g && (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-muted">{t("mng.color")}</span>
              <div role="radiogroup" aria-label={t("mng.color")} className="flex flex-wrap gap-2">
                {TINTS.map((tn) => (
                  <button key={tn.id} type="button" role="radio" aria-checked={color === tn.solid} aria-label={tn.id} onClick={() => setColor(tn.solid)}
                    className={`grid size-9 place-items-center rounded-full ${color === tn.solid ? "ring-2 ring-primary ring-offset-2 ring-offset-surface" : ""}`}
                    style={{ background: tn.bg }}><span className="size-4 rounded-full" style={{ background: tn.fg }} /></button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-muted">{t("catx.icon")}</span>
              <div role="radiogroup" aria-label={t("catx.icon")} className="grid grid-cols-8 gap-1.5">
                {Object.keys(CATEGORY_ICONS).filter((k) => k !== "more").map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={icon === k} aria-label={k} onClick={() => setIcon(k)}
                    className={`grid aspect-square place-items-center rounded-[10px] ${icon === k ? "ring-2 ring-primary" : ""}`}>
                    <CategoryIcon icon={k} color={icon === k ? color : "#a69c8c"} size={34} />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {e && (
          <>
            <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("catx.inCategory")}</span>
              <select value={groupId} onChange={(ev) => setGroupId(ev.target.value)} className={input}>
                {groups.filter((x) => !x.archived).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select></label>

            {isSpend && (
              <div className="flex flex-col gap-2 rounded-[14px] bg-mint/60 p-3">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{t("catx.recurring")}</span>
                  <input type="checkbox" role="switch" checked={recOn} onChange={(ev) => setRecOn(ev.target.checked)} className="size-5 accent-[#3d7a5f]" />
                </label>
                {recOn && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("catx.recDay")}</span>
                      <input inputMode="numeric" value={recDay} onChange={(ev) => setRecDay(ev.target.value.replace(/\D/g, "").slice(0, 2))} className={`${input} num`} /></label>
                    <label className="flex flex-col gap-1"><span className="text-xs font-semibold text-muted">{t("catx.recAmount")}</span>
                      <input inputMode="decimal" value={recAmount} onChange={(ev) => setRecAmount(ev.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" className={`${input} num`} /></label>
                  </div>
                )}
                <span className="text-xs text-muted">{t(recOn ? "catx.recHintOn" : "catx.recHint")}</span>
              </div>
            )}

            <div className="flex flex-col gap-1.5 rounded-[14px] bg-mint/60 p-3">
              <span className="text-xs font-semibold text-muted">{t("catx.merge")}</span>
              <select value={mergeTo} onChange={(ev) => { setMergeTo(ev.target.value); setArmed(null); }} aria-label={t("catx.merge")} className={input}>
                <option value="">{t("catx.mergePick")}</option>
                {candidates.map((x) => <option key={x.id} value={x.id}>{x.name} · {groupName.get(x.groupId)}</option>)}
              </select>
              {mergeTo && (armed === "merge"
                ? <button type="button" disabled={busy} onClick={() => void run(() => mergeEnvelope(hid, e.id, mergeTo))} className="h-11 rounded-[12px] bg-primary text-sm font-semibold text-on-primary disabled:opacity-60">{t("catx.mergeConfirm")}</button>
                : <button type="button" onClick={() => setArmed("merge")} className="h-11 rounded-[12px] bg-white text-sm font-semibold text-ink">{t("catx.mergeBtn")}</button>)}
              <span className="text-xs text-muted">{t("catx.mergeHint")}</span>
            </div>
          </>
        )}

        {note && <p role="alert" className="text-sm font-semibold text-over-text">{note}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={save} className="h-12 flex-1 rounded-[14px] bg-primary font-semibold text-on-primary">{t("mng.save")}</button>
          <button type="button" onClick={onClose} className="h-12 flex-1 rounded-[14px] bg-mint font-semibold">{t("mng.cancel")}</button>
        </div>
        {armed === "delete" ? (
          <button type="button" disabled={busy}
            onClick={() => void run(() => (e ? deleteEnvelope(hid, e.id) : setGroupArchived(hid, g!.id, true)))}
            className="h-11 rounded-[12px] bg-over text-sm font-semibold text-white">{t("catx.deleteConfirm")}</button>
        ) : (
          <button type="button" onClick={() => setArmed("delete")} className="h-10 text-sm font-semibold text-over-text">
            {g ? t("catx.deleteGroup") : t("catx.delete")}
          </button>
        )}
        {armed === "delete" && <p className="text-xs text-muted">{g ? t("catx.deleteGroupHint") : t("catx.deleteHint")}</p>}
      </div>
    </div>
  );
}

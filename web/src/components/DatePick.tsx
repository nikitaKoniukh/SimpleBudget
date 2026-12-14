import { useTranslation } from "react-i18next";
import { intlLocale } from "../i18n";

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "2026-12-14" → that day, keeping the current time of day (so same-day entries stay in order). */
export const dayToDate = (day: string, time = new Date()) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, time.getHours(), time.getMinutes());
};

/** Today / Yesterday / any other date (past or future). Used wherever money is logged. */
export function DatePick({ value, onChange, size = "md" }: { value: string; onChange: (day: string) => void; size?: "sm" | "md" }) {
  const { t, i18n } = useTranslation();
  const loc = intlLocale(i18n.language);
  const now = new Date();
  const today = isoDay(now), yesterday = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const other = value !== today && value !== yesterday;
  const chip = (on: boolean) => `${size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-3 py-[7px] text-[13px]"} rounded-[12px] ${on ? "bg-primary font-semibold text-on-primary" : "bg-mint text-muted"}`;
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("add2.date")}>
      {[today, yesterday].map((d, i) => (
        <button key={d} type="button" role="radio" aria-checked={value === d} onClick={() => onChange(d)} className={chip(value === d)}>
          {i === 0 ? t("add2.today") : t("add2.yesterday")}
        </button>
      ))}
      <label className={`relative flex items-center gap-1.5 ${chip(other)}`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        {other ? new Date(`${value}T12:00`).toLocaleDateString(loc, { day: "numeric", month: "long", year: value.slice(0, 4) === String(now.getFullYear()) ? undefined : "numeric" }) : t("add2.pickDate")}
        <input type="date" value={value} onChange={(e) => e.target.value && onChange(e.target.value)}
          aria-label={t("add2.pickDate")} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

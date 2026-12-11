import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { monthLabel, shiftMonth } from "../lib/month";
import { initials, MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { Icon } from "./Icon";

/** Month switcher pill + family avatars (→ settings). Same on every month-based screen. */
export function MonthHeader({ monthId, setMonthId, title }: { monthId: string; setMonthId: (m: string) => void; title?: string }) {
  const { t, i18n } = useTranslation();
  const { household, memberName } = useSession();
  const { search } = useLocation();
  return (
    <div className="flex flex-col gap-3">
      {title && <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>}
      <div className="flex items-center justify-between">
        <div className="flex items-center rounded-full bg-white/70 p-1">
          <button type="button" aria-label={t("prevMonth")} onClick={() => setMonthId(shiftMonth(monthId, -1))}
            className="grid size-9 place-items-center rounded-full text-muted active:bg-mint"><Icon name="back" size={18} stroke={2.2} className="rtl:rotate-180" /></button>
          <span className="min-w-[120px] px-1 text-center text-[15px] font-semibold">{monthLabel(monthId, intlLocale(i18n.language))}</span>
          <button type="button" aria-label={t("nextMonth")} onClick={() => setMonthId(shiftMonth(monthId, 1))}
            className="grid size-9 place-items-center rounded-full text-muted active:bg-mint"><Icon name="fwd" size={18} stroke={2.2} className="rtl:rotate-180" /></button>
        </div>
        <Link to={{ pathname: "/settings", search }} aria-label={t("nav.settings")} className="flex">
          {household?.memberIds.map((uid, i) => (
            <span key={uid} className="-ms-2 grid size-9 place-items-center rounded-full border-2 border-surface text-[13px] font-semibold text-white first:ms-0"
              style={{ background: MEMBER_COLORS[i % MEMBER_COLORS.length] }}>{initials(memberName(uid, "?"))}</span>
          ))}
        </Link>
      </div>
    </div>
  );
}

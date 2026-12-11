import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { monthLabel, shiftMonth } from "../lib/month";
import { initials, MEMBER_COLORS } from "../lib/names";
import { intlLocale } from "../i18n";
import { Icon } from "./Icon";

export function MonthHeader({ monthId, setMonthId, title }: { monthId: string; setMonthId: (m: string) => void; title?: string }) {
  const { t, i18n } = useTranslation();
  const { household, memberName } = useSession();
  const { search } = useLocation();
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <button type="button" aria-label={t("prevMonth")} onClick={() => setMonthId(shiftMonth(monthId, -1))}
          className="grid h-11 w-9 place-items-center text-muted"><Icon name="back" size={20} stroke={2} className="rtl:rotate-180" /></button>
        <div>
          <div className="text-xs font-medium text-muted">{title ?? household?.name}</div>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">{monthLabel(monthId, intlLocale(i18n.language))}</h1>
        </div>
        <button type="button" aria-label={t("nextMonth")} onClick={() => setMonthId(shiftMonth(monthId, 1))}
          className="grid h-11 w-9 place-items-center text-muted"><Icon name="fwd" size={20} stroke={2} className="rtl:rotate-180" /></button>
      </div>
      <Link to={{ pathname: "/settings", search }} aria-label={t("nav.settings")} className="flex">
        {household?.memberIds.map((uid, i) => (
          <span key={uid} className="-ms-2 grid size-8 place-items-center rounded-full border-2 border-surface text-[13px] font-semibold text-white first:ms-0"
            style={{ background: MEMBER_COLORS[i % MEMBER_COLORS.length] }}>{initials(memberName(uid, "?"))}</span>
        ))}
      </Link>
    </header>
  );
}

import { useTranslation } from "react-i18next";
import { applyLang, LANGS } from "../i18n";

export function LangSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <div role="radiogroup" aria-label={t("settings.language")} className="grid grid-cols-3 rounded-[12px] bg-mint p-[3px]">
      {LANGS.map((l) => {
        const on = i18n.language === l.code;
        return (
          <button key={l.code} type="button" role="radio" aria-checked={on} lang={l.code} dir={l.dir}
            onClick={() => applyLang(l.code)}
            className={`h-9 rounded-[10px] text-[13px] ${on ? "bg-white font-semibold text-ink" : "text-muted"}`}>
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plan } from "./Plan";
import { Stats } from "./Stats";
import { Insights } from "./Insights";

/** Plan and statistics under one tab: what we intend vs what happened. */
export function Budget() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const v0 = params.get("v");
  const view = v0 === "stats" || v0 === "years" ? v0 : "plan";
  const set = (v: "plan" | "stats" | "years") => {
    if (v === "plan") params.delete("v"); else params.set("v", v);
    setParams(params, { replace: true });
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="grid grid-cols-3 rounded-[14px] bg-mint p-[3px] lg:max-w-md">
        {(["plan", "stats", "years"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => set(v)}
            className={`h-10 rounded-[11px] text-sm ${view === v ? "bg-white font-semibold text-ink shadow-sm" : "text-muted"}`}>
            {v === "plan" ? t("nav.plan") : v === "stats" ? t("nav.stats") : t("nav.years")}
          </button>
        ))}
      </div>
      {view === "plan" ? <Plan /> : view === "stats" ? <Stats /> : <Insights />}
    </div>
  );
}

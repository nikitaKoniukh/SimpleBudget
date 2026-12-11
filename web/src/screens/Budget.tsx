import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plan } from "./Plan";
import { Stats } from "./Stats";

/** Plan and statistics under one tab: what we intend vs what happened. */
export function Budget() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view = params.get("v") === "stats" ? "stats" : "plan";
  const set = (v: "plan" | "stats") => {
    if (v === "plan") params.delete("v"); else params.set("v", v);
    setParams(params, { replace: true });
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="grid grid-cols-2 rounded-[14px] bg-mint p-[3px] lg:max-w-sm">
        {(["plan", "stats"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => set(v)}
            className={`h-10 rounded-[11px] text-sm ${view === v ? "bg-white font-semibold text-ink shadow-sm" : "text-muted"}`}>
            {v === "plan" ? t("nav.plan") : t("nav.stats")}
          </button>
        ))}
      </div>
      {view === "plan" ? <Plan /> : <Stats />}
    </div>
  );
}

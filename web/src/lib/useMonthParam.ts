import { useSearchParams } from "react-router-dom";
import { monthIdOf } from "./month";

/** Selected month lives in ?m=yyyy-MM so it survives reloads and tab switches. */
export function useMonthParam(): [string, (id: string) => void] {
  const [params, setParams] = useSearchParams();
  const m = params.get("m");
  const monthId = m && /^\d{4}-\d{2}$/.test(m) ? m : monthIdOf(new Date());
  return [monthId, (id) => setParams(id === monthIdOf(new Date()) ? {} : { m: id }, { replace: true })];
}

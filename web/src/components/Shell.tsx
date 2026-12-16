import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Icon, type IconName } from "./Icon";
import { useSession } from "../data/session";
import { saveBill, setEnvelopeRecurring, useCatalog } from "../v2/client";

type Tab = { to: string; icon: IconName; key: string };
const left: Tab[] = [{ to: "/", icon: "home", key: "nav.home" }, { to: "/activity", icon: "list", key: "nav.activity" }];
const right: Tab[] = [{ to: "/budget", icon: "pie", key: "nav.budget" }, { to: "/pots", icon: "pig", key: "nav.pots" }];
const side: Tab[] = [...left, ...right, { to: "/settings", icon: "gear", key: "nav.settings" }];

/** Phone: tab bar with the add button built in (nothing floats over content). Wide: side menu. */
export function Shell() {
  const { t } = useTranslation();
  const { household } = useSession();
  const { search } = useLocation();
  const month = new URLSearchParams(search).get("m");
  const keep = month ? `?m=${month}` : "";
  const [writeError, setWriteError] = useState(false);
  // One-time move: an old "recurring bill" tied to a subcategory becomes that subcategory's monthly payment.
  const cat = useCatalog(household?.id ?? null);
  useEffect(() => {
    if (!household || cat.loading) return;
    for (const b of cat.bills) {
      const env = b.envelopeId ? cat.envelopes.find((e) => e.id === b.envelopeId) : undefined;
      if (!env || env.recurring) continue;
      void setEnvelopeRecurring(household.id, env, { day: b.dayOfMonth, amount: b.amount })
        .then(() => { void saveBill(household.id, b.id, { name: b.name, amount: b.amount, dayOfMonth: b.dayOfMonth, envelopeId: b.envelopeId, active: false }); });
    }
  }, [household, cat.loading, cat.bills, cat.envelopes]);
  useEffect(() => {
    const on = () => setWriteError(true);
    window.addEventListener("sm:write-error", on);
    return () => window.removeEventListener("sm:write-error", on);
  }, []);

  const tab = (x: Tab) => (
    <NavLink key={x.to} to={{ pathname: x.to, search: keep }} end={x.to === "/"}
      className={({ isActive }) => `flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "font-semibold text-primary" : "font-medium text-muted"}`}>
      <Icon name={x.icon} size={23} />
      {t(x.key)}
    </NavLink>
  );

  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:gap-1 lg:p-5">
        <div className="mb-6 px-3">
          <div className="font-display text-2xl font-semibold tracking-tight">SyncMonth</div>
          <div className="text-sm text-muted">{household?.name}</div>
        </div>
        {side.map((x) => (
          <NavLink key={x.to} to={{ pathname: x.to, search: keep }} end={x.to === "/"}
            className={({ isActive }) => `flex h-11 items-center gap-3 rounded-[14px] px-3 text-[15px] ${isActive ? "bg-white/80 font-semibold text-primary" : "text-ink hover:bg-white/50"}`}>
            <Icon name={x.icon} />{t(x.key)}
          </NavLink>
        ))}
        <NavLink to={{ pathname: "/add", search: keep }}
          className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[16px] bg-primary font-semibold text-on-primary">
          <Icon name="plus" stroke={2.2} />{t("add")}
        </NavLink>
      </aside>

      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-[calc(14px+env(safe-area-inset-top))] lg:px-8 lg:pb-10 lg:pt-8">
        {writeError && (
          <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-[14px] bg-over/15 px-4 py-3 text-sm font-semibold text-over-text">
            {t("writeError")}
            <button type="button" onClick={() => setWriteError(false)} className="shrink-0 text-xs underline">OK</button>
          </div>
        )}
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/5 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="mx-auto grid h-16 max-w-[520px] grid-cols-5 items-center px-1">
          {left.map(tab)}
          <div className="grid place-items-center">
            <NavLink to={{ pathname: "/add", search: keep }} aria-label={t("add")}
              className="grid size-[52px] -translate-y-2 place-items-center rounded-[18px] bg-primary text-on-primary shadow-[0_6px_16px_rgba(61,122,95,0.35)] active:scale-95">
              <Icon name="plus" size={26} stroke={2.3} />
            </NavLink>
          </div>
          {right.map(tab)}
        </div>
      </nav>
    </div>
  );
}

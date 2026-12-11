import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Icon, type IconName } from "./Icon";
import { useSession } from "../data/session";

const tabs: { to: string; icon: IconName; key: string }[] = [
  { to: "/", icon: "home", key: "nav.home" },
  { to: "/activity", icon: "list", key: "nav.activity" },
  { to: "/stats", icon: "chart", key: "nav.stats" },
  { to: "/pots", icon: "pig", key: "nav.pots" },
];
const extra: { to: string; icon: IconName; key: string }[] = [
  { to: "/plan", icon: "plan", key: "nav.plan" },
  { to: "/settings", icon: "gear", key: "nav.settings" },
];

/** Bottom tabs + FAB on phones, side menu on wide screens. */
export function Shell() {
  const { t } = useTranslation();
  const { household } = useSession();
  const { search } = useLocation(); // keep ?m=yyyy-MM when switching tabs

  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:gap-1 lg:p-5">
        <div className="mb-6 px-3">
          <div className="font-display text-2xl font-semibold tracking-tight">SyncMonth</div>
          <div className="text-sm text-muted">{household?.name}</div>
        </div>
        {[...tabs, ...extra].map((tab) => (
          <NavLink key={tab.to} to={{ pathname: tab.to, search }} end={tab.to === "/"}
            className={({ isActive }) =>
              `flex h-11 items-center gap-3 rounded-[14px] px-3 text-[15px] ${isActive ? "bg-white/80 font-semibold text-primary" : "text-ink hover:bg-white/50"}`}>
            <Icon name={tab.icon} />
            {t(tab.key)}
          </NavLink>
        ))}
        <NavLink to={{ pathname: "/add", search }}
          className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[16px] bg-primary font-semibold text-on-primary">
          <Icon name="plus" stroke={2.2} />
          {t("add")}
        </NavLink>
      </aside>

      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 pb-32 pt-5 lg:px-8 lg:pb-10 lg:pt-8">
        <Outlet />
      </main>

      <NavLink to={{ pathname: "/add", search }} aria-label={t("add")}
        className="fixed bottom-[calc(96px+env(safe-area-inset-bottom))] end-4 grid size-[60px] place-items-center rounded-[20px] bg-primary text-on-primary shadow-[0_4px_12px_rgba(61,122,95,0.35)] lg:hidden">
        <Icon name="plus" size={26} stroke={2.2} />
      </NavLink>

      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-ink/5 bg-white/85 px-2 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={{ pathname: tab.to, search }} end={tab.to === "/"}
            className={({ isActive }) =>
              `flex min-h-11 flex-col items-center gap-0.5 text-[11px] ${isActive ? "font-semibold text-primary" : "font-medium text-muted"}`}>
            <Icon name={tab.icon} />
            {t(tab.key)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { fetchAllTx, useCatalog } from "../v2/client";
import { download, transactionsCsv } from "../lib/csv";
import { SHARED } from "../v2/schema";
import { useSession } from "../data/session";
import { LangSwitch } from "../components/LangSwitch";
import { initials, MEMBER_COLORS } from "../lib/names";

export function Settings() {
  const { t } = useTranslation();
  const { household, firebaseUser, memberName, signOut } = useSession();
  const { search } = useLocation();
  const cat = useCatalog(household?.id ?? null);
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    if (!household) return;
    setExporting(true);
    try {
      const txs = await fetchAllTx(household.id);
      const names = new Map<string, string>([...cat.envelopes, ...cat.sources, ...cat.debts].map((x) => [x.id, x.name] as [string, string]));
      const envGroup = new Map(cat.envelopes.map((e) => [e.id, e.groupId]));
      const groupName = new Map(cat.groups.map((g) => [g.id, g.name]));
      const csv = transactionsCsv(txs, names, (env) => groupName.get(envGroup.get(env ?? "") ?? "") ?? "",
        (uid) => (uid === SHARED ? t("add2.shared") : memberName(uid, "")), (ty) => t(`act.t_${ty}`));
      download(`syncmonth-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    } finally { setExporting(false); }
  };
  // Recurring payments now live on subcategories; the old list shows only while unconverted bills remain.
  const links = ([["categories", "mng.categories"], ["bills", "mng.bills"], ["debts", "mng.debts"], ["sources", "mng.sources"]] as const)
    .filter(([to]) => to !== "bills" || cat.bills.length > 0);
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <h1 className="font-display text-[26px] font-semibold tracking-tight">{t("nav.settings")}</h1>
      {household && (
        <section className="panel flex flex-col gap-3 p-4">
          <h2 className="text-[15px] font-bold">{household.name}</h2>
          <div className="grid grid-cols-2 gap-2">
            {household.memberIds.map((uid, i) => {
              const name = memberName(uid, uid === firebaseUser?.uid ? firebaseUser.displayName ?? "" : "");
              return (
                <div key={uid} className="flex items-center gap-2.5">
                  <div className="grid size-10 shrink-0 place-items-center rounded-full font-bold text-white"
                    style={{ background: MEMBER_COLORS[i % MEMBER_COLORS.length] }}>{initials(name)}</div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{name}</div>
                    {uid === firebaseUser?.uid && <div className="text-xs text-muted">{t("settings.you")}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          {household.inviteCode && (
            <div className="flex items-center gap-2.5 rounded-[14px] bg-mint px-3 py-2.5">
              <div className="flex-1">
                <div className="text-xs font-semibold text-muted">{t("settings.invite")}</div>
                <div className="text-lg font-bold tracking-[3px]">{household.inviteCode}</div>
              </div>
              <button type="button" onClick={() => void navigator.clipboard?.writeText(household.inviteCode)}
                className="h-10 rounded-[12px] bg-primary px-3.5 text-[13px] font-semibold text-on-primary">{t("settings.copy")}</button>
            </div>
          )}
        </section>
      )}
      <section className="panel px-4 py-0.5">
        {links.map(([to, key]) => (
          <Link key={to} to={{ pathname: `/settings/${to}`, search }}
            className="flex min-h-12 items-center justify-between border-b border-ink/5 text-sm text-ink no-underline">
            {t(key)}<span aria-hidden="true" className="text-muted rtl:rotate-180">›</span>
          </Link>
        ))}
        <button type="button" onClick={() => void exportCsv()} disabled={exporting}
          className="flex min-h-12 w-full items-center justify-between text-start text-sm disabled:opacity-60">
          {exporting ? t("mng.exporting") : t("mng.export")}<span aria-hidden="true" className="text-muted">↓</span>
        </button>
      </section>
      <section className="panel p-4">
        <div className="mb-1.5 text-xs font-semibold text-muted">{t("settings.language")}</div>
        <LangSwitch />
      </section>
      <button type="button" onClick={() => void signOut()} className="h-12 rounded-[16px] text-sm font-semibold text-over-text">
        {t("signOut")}
      </button>
    </div>
  );
}

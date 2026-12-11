import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { LangSwitch } from "../components/LangSwitch";
import { initials, MEMBER_COLORS } from "../lib/names";

export function Settings() {
  const { t } = useTranslation();
  const { household, firebaseUser, memberName, signOut } = useSession();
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
        </section>
      )}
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

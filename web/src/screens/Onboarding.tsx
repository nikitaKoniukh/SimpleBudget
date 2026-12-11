import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { createHousehold, joinHousehold } from "../data/household";

export function Onboarding() {
  const { t, i18n } = useTranslation();
  const { firebaseUser, signOut } = useSession();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!firebaseUser) return null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch { setError(t("onb.error")); } finally { setBusy(false); }
  };
  const input = "h-12 w-full rounded-[14px] border border-ink/15 bg-white px-3.5 text-base outline-none focus:border-[1.5px] focus:border-primary";

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-4">
        <div className="text-center">
          <h1 className="font-display text-3xl font-semibold tracking-tight">{t("onb.title")}</h1>
          <p className="mt-1 text-sm text-muted">{firebaseUser.email}</p>
        </div>
        <section className="panel flex flex-col gap-3 p-5">
          <h2 className="font-bold">{t("onb.join")}</h2>
          <p className="text-sm text-muted">{t("onb.joinHint")}</p>
          <label><span className="sr-only">{t("onb.code")}</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="K7Q29M" autoCapitalize="characters" className={`${input} text-center font-bold tracking-[4px]`} /></label>
          <button type="button" disabled={busy || code.length !== 6}
            onClick={() => void run(async () => { if (!(await joinHousehold(firebaseUser, code, i18n.language))) setError(t("onb.notFound")); })}
            className="h-12 rounded-[14px] bg-primary font-semibold text-on-primary disabled:opacity-50">{t("onb.joinBtn")}</button>
        </section>
        <section className="panel flex flex-col gap-3 p-5">
          <h2 className="font-bold">{t("onb.create")}</h2>
          <label><span className="sr-only">{t("onb.familyName")}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("onb.familyName")} className={input} /></label>
          <button type="button" disabled={busy || !name.trim()} onClick={() => void run(() => createHousehold(firebaseUser, name, i18n.language))}
            className="h-12 rounded-[14px] bg-mint font-semibold text-ink disabled:opacity-50">{t("onb.createBtn")}</button>
        </section>
        {error && <p role="alert" className="text-center text-sm font-semibold text-over-text">{error}</p>}
        <button type="button" onClick={() => void signOut()} className="h-11 text-sm font-semibold text-muted">{t("signOut")}</button>
      </div>
    </div>
  );
}

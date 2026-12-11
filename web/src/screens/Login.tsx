import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../data/session";
import { LangSwitch } from "../components/LangSwitch";

export function Login() {
  const { t } = useTranslation();
  const { signIn, authError } = useSession();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="panel w-full max-w-sm p-8 text-center">
        <img src="/icon.svg" alt="" className="mx-auto size-16" />
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">{t("appName")}</h1>
        <p className="mt-1 text-muted">{t("tagline")}</p>
        <button type="button" disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(false);
            try { await signIn(); } catch { setError(true); } finally { setBusy(false); }
          }}
          className="mt-8 flex h-12 w-full items-center justify-center gap-3 rounded-[16px] bg-primary font-semibold text-on-primary disabled:opacity-60">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#fff" d="M44.5 20H24v8.5h11.8C34.7 33.9 30.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 4.1 29.6 2 24 2 11.8 2 2 11.8 2 24s9.8 22 22 22c11 0 21-8 21-22 0-1.3-.2-2.7-.5-4z"/></svg>
          {t("signInGoogle")}
        </button>
        {(error || authError) && <p role="alert" className="mt-3 text-sm font-semibold text-over-text">{t("signInError")}</p>}
        <div className="mt-8"><LangSwitch /></div>
      </div>
    </div>
  );
}

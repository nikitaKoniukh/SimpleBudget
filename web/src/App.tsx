import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SessionProvider, useSession } from "./data/session";
import { Shell } from "./components/Shell";
import { Home } from "./screens/Home";
import { Login } from "./screens/Login";
import { Placeholder } from "./screens/Placeholder";
import { Settings } from "./screens/Settings";
import { QuickAdd } from "./screens/QuickAdd";
import { Activity } from "./screens/Activity";

function Gate() {
  const { t } = useTranslation();
  const { authReady, firebaseUser, user, household, loading, signOut } = useSession();
  if (!authReady) return null;
  if (!firebaseUser) return <Login />;
  if (loading) return <p className="p-6 text-muted">{t("loading")}</p>;
  if (!user?.activeHouseholdId || !household) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="panel max-w-sm p-6 text-center">
          <p>{t("noHousehold")}</p>
          <p className="mt-2 text-sm text-muted">{firebaseUser.email}</p>
          <button type="button" onClick={() => void signOut()} className="mt-4 h-11 font-semibold text-primary">{t("signOut")}</button>
        </div>
      </div>
    );
  }
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="activity" element={<Activity />} />
        <Route path="stats" element={<Placeholder titleKey="nav.stats" />} />
        <Route path="pots" element={<Placeholder titleKey="nav.pots" />} />
        <Route path="plan" element={<Placeholder titleKey="nav.plan" />} />
        
        <Route path="settings" element={<Settings />} />
        <Route path="add" element={<><Home /><QuickAdd /></>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Gate />
      </SessionProvider>
    </BrowserRouter>
  );
}

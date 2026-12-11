import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SessionProvider, useSession } from "./data/session";
import { Shell } from "./components/Shell";
import { Home } from "./screens/Home";
import { Login } from "./screens/Login";
import { Settings } from "./screens/Settings";
import { QuickAdd } from "./screens/QuickAdd";
import { Activity } from "./screens/Activity";
import { Pots } from "./screens/Pots";
import { Manage } from "./screens/Manage";
import { Onboarding } from "./screens/Onboarding";
import { Budget } from "./screens/Budget";

function Gate() {
  const { t } = useTranslation();
  const { authReady, firebaseUser, user, household, loading } = useSession();
  if (!authReady) return null;
  if (!firebaseUser) return <Login />;
  if (loading) return <p className="p-6 text-muted">{t("loading")}</p>;
  if (!user?.activeHouseholdId || !household) return <Onboarding />;
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="activity" element={<Activity />} />
        <Route path="budget" element={<Budget />} />
        <Route path="stats" element={<Navigate to="/budget?v=stats" replace />} />
        <Route path="pots" element={<Pots />} />
        <Route path="plan" element={<Navigate to="/budget" replace />} />
        
        <Route path="settings" element={<Settings />} />
        <Route path="settings/:what" element={<Manage />} />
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

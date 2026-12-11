import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from "firebase/auth";
import { auth, googleProvider } from "../lib/firebase";
import { useDocument } from "./hooks";
import { parseHousehold, parseUser } from "./parse";
import type { AppUser, Household } from "./types";
import { DEMO, demoHousehold } from "./demo";

interface Session {
  authReady: boolean;
  firebaseUser: User | null;
  user: AppUser | null;
  household: Household | null;
  loading: boolean;
  signIn: () => Promise<void>;
  authError: string | null;
  signOut: () => Promise<void>;
  memberName: (uid?: string, fallback?: string) => string;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Result of a redirect sign-in (home-screen app on iPhone) after it comes back.
  useEffect(() => {
    getRedirectResult(auth).catch((e: { code?: string }) => setAuthError(e.code ?? "auth/error"));
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setFirebaseUser(u);
        setAuthReady(true);
      }),
    [],
  );

  const userDoc = useDocument(firebaseUser ? `users/${firebaseUser.uid}` : null, parseUser);
  const hid = userDoc.data?.activeHouseholdId;
  const householdDoc = useDocument(hid ? `households/${hid}` : null, parseHousehold);

  const value: Session = {
    authReady,
    firebaseUser,
    user: userDoc.data,
    household: householdDoc.data,
    loading: !authReady || userDoc.loading || householdDoc.loading,
    authError,
    signIn: async () => {
      setAuthError(null);
      // A home-screen web app on iOS can't open popups: go via a full-page redirect.
      const standalone = window.matchMedia("(display-mode: standalone)").matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (standalone) return signInWithRedirect(auth, googleProvider);
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          return signInWithRedirect(auth, googleProvider);
        }
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") throw e;
      }
    },
    signOut: () => signOut(auth),
    memberName: (uid, fallback) => {
      const n = uid ? householdDoc.data?.memberProfiles[uid]?.name?.trim() : undefined;
      return n || fallback || "";
    },
  };
  const demo: Session = {
    ...value,
    authReady: true,
    firebaseUser: { uid: "u1", displayName: "Никита", email: "demo@example.com" } as User,
    user: { id: "u1", email: "demo@example.com", householdIds: ["demo"], activeHouseholdId: "demo", localeCode: "ru" },
    household: demoHousehold,
    loading: false,
    memberName: (uid, fallback) => (uid && demoHousehold.memberProfiles[uid]?.name) || fallback || "",
  };
  return <Ctx.Provider value={DEMO ? demo : value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

import { arrayUnion, collection, doc, writeBatch } from "firebase/firestore";
import type { User } from "firebase/auth";
import { app, db } from "../lib/firebase";

// Same alphabet as the Flutter app (no 0/O/1/I).
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function inviteCode(): string {
  const r = crypto.getRandomValues(new Uint32Array(6));
  return Array.from(r, (x) => CHARS[x % CHARS.length]).join("");
}

const profileName = (u: User) => u.displayName?.split(" ")[0] || u.email?.split("@")[0] || "";

export async function createHousehold(u: User, name: string, lang: string) {
  const ref = doc(collection(db, "households"));
  const b = writeBatch(db);
  b.set(ref, {
    name: name.trim(), memberIds: [u.uid], inviteCode: inviteCode(), currency: "ILS", createdBy: u.uid,
    memberProfiles: { [u.uid]: { name: profileName(u), role: "owner" } }, schemaVersion: 2,
  });
  b.set(doc(db, `users/${u.uid}`), {
    email: u.email ?? "", displayName: u.displayName ?? null, householdIds: arrayUnion(ref.id), activeHouseholdId: ref.id, localeCode: lang,
  }, { merge: true });
  await b.commit();
}

/** Returns false when no household has this code. Runs on the server (joinHousehold function). */
export async function joinHousehold(_u: User, code: string): Promise<boolean> {
  const { getFunctions, httpsCallable } = await import("firebase/functions");
  try {
    await httpsCallable(getFunctions(app, "europe-west1"), "joinHousehold")({ code: code.trim().toUpperCase() });
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === "functions/not-found") return false;
    throw e;
  }
}

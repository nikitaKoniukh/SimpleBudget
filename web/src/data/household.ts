import { arrayUnion, collection, doc, getDocs, limit, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "../lib/firebase";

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

/** Returns false when no household has this code. */
export async function joinHousehold(u: User, code: string, lang: string): Promise<boolean> {
  const snap = await getDocs(query(collection(db, "households"), where("inviteCode", "==", code.trim().toUpperCase()), limit(1)));
  const h = snap.docs[0];
  if (!h) return false;
  if (!(h.get("memberIds") ?? []).includes(u.uid)) {
    // Rules allow a non-member to change only memberIds (+1, themselves) and memberProfiles.
    await updateDoc(h.ref, { memberIds: arrayUnion(u.uid), [`memberProfiles.${u.uid}`]: { name: profileName(u), role: "editor" } });
  }
  await setDoc(doc(db, `users/${u.uid}`), {
    email: u.email ?? "", displayName: u.displayName ?? null, householdIds: arrayUnion(h.id), activeHouseholdId: h.id, localeCode: lang,
  }, { merge: true });
  return true;
}

import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

// Public web config: it ships in the bundle; access is governed by Firestore rules.
const firebaseConfig = {
  apiKey: "AIzaSyC6A3oxkbzAyYTjMYkJ8nESrLR53yxXvYY",
  // Served from Firebase Hosting → use our own origin, so the sign-in redirect stays
  // first-party (Safari/iOS block the third-party storage a foreign authDomain needs).
  authDomain: /\.(web\.app|firebaseapp\.com)$/.test(location.hostname) ? location.host : "simplebudget-family.firebaseapp.com",
  projectId: "simplebudget-family",
  storageBucket: "simplebudget-family.firebasestorage.app",
  messagingSenderId: "339787672116",
  appId: "1:339787672116:web:b189145544326f250a7861",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// Offline cache shared across tabs, so the PWA opens instantly and works offline.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

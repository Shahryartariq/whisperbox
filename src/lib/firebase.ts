import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";

export const useEmulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true";

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "demo-key",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-whisperbox",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let clients: { app: FirebaseApp; auth: Auth } | null = null;

/**
 * Lazily creates the Firebase app and its sign-in client (browser only). The
 * database client is much bigger and lives in firestore.ts, so pages that don't
 * read or write anything never download it.
 */
export function firebase() {
  if (clients) return clients;

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  // initializeAuth (not getAuth) skips the popup/redirect helper, which would load
  // an extra Google script and iframe that anonymous sign-in never needs.
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  });
  if (useEmulator) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

  clients = { app, auth };
  return clients;
}

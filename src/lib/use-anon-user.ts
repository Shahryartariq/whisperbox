"use client";

import type { User } from "firebase/auth";
import { useEffect, useState } from "react";

// One sign-in at a time for the whole page. Several components use this hook;
// without this, each could create its own anonymous account and the browser's
// ID could change mid-visit.
let signingIn: Promise<User> | null = null;

/**
 * Returns this browser's anonymous account, creating it if there is none yet.
 * Call it when somebody starts writing, not when a page opens: people who only
 * read don't need an account, and Firebase limits how many one network can create.
 */
export function signIn(): Promise<User> {
  signingIn ??= (async () => {
    const [{ firebase }, { signInAnonymously }] = await Promise.all([
      import("./firebase"),
      import("firebase/auth"),
    ]);
    const { auth } = firebase();
    await auth.authStateReady();
    return auth.currentUser ?? (await signInAnonymously(auth)).user;
  })().finally(() => {
    signingIn = null;
  });
  return signingIn;
}

/** Like signIn, but without a connection it waits for one, the way Firestore's writes do. */
export async function signInToSend(): Promise<User> {
  for (;;) {
    try {
      return await signIn();
    } catch (e) {
      if (navigator.onLine) throw e;
      await new Promise((r) => window.addEventListener("online", r, { once: true }));
    }
  }
}

/** Gets a head start on what sending needs. Sending itself reports any failure. */
export function prepareToSend() {
  signIn().catch(() => {});
  import("./whisper").catch(() => {});
}

/**
 * The anonymous account this browser already has, if any. `ready` turns true once
 * that's known. Only a browser that wrote something before has one, so without an
 * account it can't be the asker of any question.
 * Firebase is loaded on demand so it doesn't slow down the first paint.
 */
export function useAnonUser() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    (async () => {
      const [{ firebase }, { onAuthStateChanged }] = await Promise.all([
        import("./firebase"),
        import("firebase/auth"),
      ]);
      if (cancelled) return;
      stop = onAuthStateChanged(firebase().auth, (u) => {
        setUser(u);
        setReady(true);
      });
    })().catch(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return { user, ready };
}

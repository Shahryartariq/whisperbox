"use client";

import { useEffect, useState } from "react";

/** Offline, Firestore keeps a write waiting instead of failing. After this long, say so. */
const SLOW_AFTER_MS = 6000;

/**
 * For a form that is `busy` sending. Returns true once it's taking long, and has
 * the browser ask before closing the page, because what's waiting would be lost.
 */
export function useSending(busy: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(t);
      setSlow(false);
    };
  }, [busy]);
  return slow;
}

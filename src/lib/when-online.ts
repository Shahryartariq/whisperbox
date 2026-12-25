/**
 * Runs a request. Without a connection it waits for one and tries again, the way
 * Firestore's own writes do, instead of failing.
 */
export async function whenOnline<T>(request: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await request();
    } catch (e) {
      if (navigator.onLine !== false) throw e;
      await new Promise((resolve) => window.addEventListener("online", resolve, { once: true }));
    }
  }
}

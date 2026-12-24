import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { firebase, useEmulator } from "./firebase";

let db: Firestore | null = null;

/** Lazily creates the database client (browser only). */
export function firestore(): Firestore {
  if (db) return db;
  // firebase() also sets up sign-in, so writes carry this browser's identity.
  db = getFirestore(firebase().app);
  if (useEmulator) connectFirestoreEmulator(db, "127.0.0.1", 8080);
  return db;
}

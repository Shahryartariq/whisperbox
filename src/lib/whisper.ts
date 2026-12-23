import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type FirestoreError,
  type Timestamp,
} from "firebase/firestore";
import { customAlphabet } from "nanoid";
import { firebase } from "./firebase";
import { ID_ALPHABET } from "./limits";

const newId = customAlphabet(ID_ALPHABET, 8);

/** Trims and stops walls of blank lines (three or more line breaks become two). */
const tidy = (text: string) => text.trim().replace(/\n{3,}/g, "\n\n");

export type Question = {
  id: string;
  text: string;
  ownerUid: string;
  open: boolean;
  createdAt: Date | null;
};

export type Reply = {
  id: string;
  text: string;
  createdAt: Date | null;
};

const toDate = (t: unknown) => (t ? (t as Timestamp).toDate() : null);

/**
 * Creates a question. The batch also stamps limits/{uid}, which the security
 * rules use to rate-limit question creation.
 */
export async function createQuestion(uid: string, text: string): Promise<string> {
  const { db } = firebase();
  const id = newId();
  const batch = writeBatch(db);
  batch.set(doc(db, "questions", id), {
    text: tidy(text),
    ownerUid: uid,
    open: true,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "limits", uid), { lastQuestionAt: serverTimestamp() }, { merge: true });
  await batch.commit();
  return id;
}

/** Adds an anonymous reply. No user id is stored on the reply. */
export async function addReply(uid: string, questionId: string, text: string) {
  const { db } = firebase();
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "questions", questionId, "replies")), {
    text: tidy(text),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "limits", uid), { lastReplyAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}

/**
 * Without a connection, Firestore reports what's in its (empty) local cache: a
 * question that doesn't exist and a wall with no answers. That isn't an answer
 * from the database, so it must not be shown as "deleted" or "no answers yet".
 * includeMetadataChanges makes sure the real answer still arrives afterwards,
 * even when it turns out to be the same.
 */
const CONFIRMED = { includeMetadataChanges: true };

export function watchQuestion(
  id: string,
  onData: (q: Question | null) => void,
  onError: (e: FirestoreError) => void,
  onUnreachable: () => void,
) {
  const { db } = firebase();
  return onSnapshot(
    doc(db, "questions", id),
    CONFIRMED,
    (snap) => {
      if (!snap.exists()) {
        const unconfirmed = snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
        return unconfirmed ? onUnreachable() : onData(null);
      }
      const d = snap.data({ serverTimestamps: "estimate" });
      onData({
        id: snap.id,
        text: d.text,
        ownerUid: d.ownerUid,
        open: d.open,
        createdAt: toDate(d.createdAt),
      });
    },
    onError,
  );
}

/**
 * Watches the newest `max` answers. One extra is requested, so the caller also
 * learns whether there are older ones to show.
 */
export function watchReplies(
  questionId: string,
  max: number,
  onData: (replies: Reply[], hasOlder: boolean) => void,
  onError: (e: FirestoreError) => void,
) {
  const { db } = firebase();
  const q = query(
    collection(db, "questions", questionId, "replies"),
    orderBy("createdAt", "desc"),
    limit(max + 1),
  );
  return onSnapshot(
    q,
    CONFIRMED,
    (snap) => {
      if (snap.empty && snap.metadata.fromCache) return;
      onData(
        snap.docs.slice(0, max).map((r) => {
          const d = r.data({ serverTimestamps: "estimate" });
          return { id: r.id, text: d.text, createdAt: toDate(d.createdAt) };
        }),
        snap.docs.length > max,
      );
    },
    onError,
  );
}

/** How many answers a question has, without downloading them. */
export async function countReplies(questionId: string) {
  const { db } = firebase();
  const snap = await getCountFromServer(collection(db, "questions", questionId, "replies"));
  return snap.data().count;
}

/** Questions created from this browser (its anonymous account). */
export function watchMyQuestions(
  uid: string,
  onData: (qs: Question[]) => void,
  onError: (e: FirestoreError) => void,
) {
  const { db } = firebase();
  return onSnapshot(
    query(collection(db, "questions"), where("ownerUid", "==", uid)),
    (snap) => {
      const qs = snap.docs.map((s) => {
        const d = s.data({ serverTimestamps: "estimate" });
        return {
          id: s.id,
          text: d.text,
          ownerUid: d.ownerUid,
          open: d.open,
          createdAt: toDate(d.createdAt),
        };
      });
      qs.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      onData(qs);
    },
    onError,
  );
}

export async function setQuestionOpen(id: string, open: boolean) {
  const { db } = firebase();
  await updateDoc(doc(db, "questions", id), { open });
}

export async function deleteReply(questionId: string, replyId: string) {
  const { db } = firebase();
  await deleteDoc(doc(db, "questions", questionId, "replies", replyId));
}

/**
 * Deletes every reply, then the question itself. The question is closed first,
 * so an answer sent meanwhile is refused instead of being left behind. Answers
 * are read from the server, because the local cache may hold only some of them.
 */
export async function deleteQuestion(id: string) {
  const { db } = firebase();
  const replyList = collection(db, "questions", id, "replies");
  // Fails straight away when offline, before anything has changed.
  await getCountFromServer(replyList);
  await updateDoc(doc(db, "questions", id), { open: false });
  const replies = await getDocsFromServer(replyList);
  for (let i = 0; i < replies.docs.length; i += 400) {
    const batch = writeBatch(db);
    replies.docs.slice(i, i + 400).forEach((r) => batch.delete(r.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, "questions", id));
}

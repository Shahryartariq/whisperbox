import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type FirestoreError,
  type Timestamp,
  type WriteBatch,
} from "firebase/firestore";
import { customAlphabet } from "nanoid";
import { wasRefused } from "./errors";
import { firestore } from "./firestore";
import { ID_ALPHABET } from "./limits";
import { tidy } from "./text";
import { whenOnline } from "./when-online";

const newId = customAlphabet(ID_ALPHABET, 8);

export type Question = {
  id: string;
  text: string;
  ownerUid: string;
  open: boolean;
  createdAt: Date | null;
  /** The newest answer's id. Changes with every answer, so it says when to count again. */
  lastReplyId: string | null;
};

export type Reply = {
  id: string;
  text: string;
  createdAt: Date | null;
};

const toDate = (t: unknown) => (t ? (t as Timestamp).toDate() : null);

function toQuestion(snap: DocumentSnapshot): Question {
  const d = snap.data({ serverTimestamps: "estimate" })!;
  return {
    id: snap.id,
    text: d.text,
    ownerUid: d.ownerUid,
    open: d.open,
    createdAt: toDate(d.createdAt),
    lastReplyId: d.lastReplyId ?? null,
  };
}

let wantNames: Promise<boolean> | null = null;

/**
 * The rules in this repository want each write to name the question or answer it
 * adds. Rules are published by hand, separately from the app, and the ones before
 * refuse the extra field, so ask which are live. Only the new ones allow this read.
 * (Sending the new format and falling back when it's refused isn't an option: after
 * a refused write, Firestore can take many seconds to send the next one.)
 * TODO: remove this, and /meta in the rules, once the new rules are live (AUDIT.md, S1).
 */
export function rulesWantNames() {
  wantNames ??= getDocFromServer(doc(firestore(), "meta", "rules")).then(
    () => true,
    (e) => {
      if (wasRefused(e)) return false;
      wantNames = null;
      throw e;
    },
  );
  return wantNames;
}

async function commitNamed(build: (named: boolean) => WriteBatch) {
  const named = await whenOnline(rulesWantNames);
  try {
    await build(named).commit();
  } catch (e) {
    // The new rules may have been published while this page was open. Ask again next time.
    if (!named && wasRefused(e)) wantNames = null;
    throw e;
  }
}

/**
 * Creates a question. The batch also stamps limits/{uid}, which the security
 * rules use to rate-limit question creation.
 */
export async function createQuestion(uid: string, text: string): Promise<string> {
  const db = firestore();
  const id = newId();
  await commitNamed((named) =>
    writeBatch(db)
      .set(doc(db, "questions", id), {
        text: tidy(text),
        ownerUid: uid,
        open: true,
        createdAt: serverTimestamp(),
      })
      .set(
        doc(db, "limits", uid),
        { lastQuestionAt: serverTimestamp(), ...(named && { lastQuestionId: id }) },
        { merge: true },
      ),
  );
  return id;
}

/**
 * Adds an anonymous reply. No user id is stored on the reply, and the reply's id
 * is noted on the question, never next to the user id.
 */
export async function addReply(uid: string, questionId: string, text: string) {
  const db = firestore();
  const question = doc(db, "questions", questionId);
  const reply = doc(collection(question, "replies"));
  await commitNamed((named) => {
    const batch = writeBatch(db)
      .set(reply, { text: tidy(text), createdAt: serverTimestamp() })
      .set(doc(db, "limits", uid), { lastReplyAt: serverTimestamp() }, { merge: true });
    return named ? batch.update(question, { lastReplyId: reply.id }) : batch;
  });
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
  const db = firestore();
  return onSnapshot(
    doc(db, "questions", id),
    CONFIRMED,
    (snap) => {
      if (!snap.exists()) {
        const unconfirmed = snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
        return unconfirmed ? onUnreachable() : onData(null);
      }
      onData(toQuestion(snap));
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
  const db = firestore();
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
  const db = firestore();
  const snap = await getCountFromServer(collection(db, "questions", questionId, "replies"));
  return snap.data().count;
}

/** Questions created from this browser (its anonymous account). */
export function watchMyQuestions(
  uid: string,
  onData: (qs: Question[]) => void,
  onError: (e: FirestoreError) => void,
) {
  const db = firestore();
  return onSnapshot(
    query(collection(db, "questions"), where("ownerUid", "==", uid)),
    (snap) => {
      const qs = snap.docs.map(toQuestion);
      qs.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      onData(qs);
    },
    onError,
  );
}

export async function setQuestionOpen(id: string, open: boolean) {
  const db = firestore();
  await updateDoc(doc(db, "questions", id), { open });
}

export async function deleteReply(questionId: string, replyId: string) {
  const db = firestore();
  await deleteDoc(doc(db, "questions", questionId, "replies", replyId));
}

/**
 * Deletes every reply, then the question itself. The question is closed first,
 * so an answer sent meanwhile is refused instead of being left behind. Answers
 * are read from the server, because the local cache may hold only some of them.
 */
export async function deleteQuestion(id: string) {
  const db = firestore();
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

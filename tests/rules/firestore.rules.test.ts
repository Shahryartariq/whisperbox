// Security-rules tests. They need the official Firestore emulator (Java):
//   pnpm test:rules
// CI runs them on every push (.github/workflows/ci.yml).
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-whisperbox-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});

afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const db = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

function askBatch(f: Firestore, uid: string, id: string, data: Record<string, unknown> = {}) {
  const b = writeBatch(f);
  b.set(doc(f, "questions", id), {
    text: "Who loves me?",
    ownerUid: uid,
    open: true,
    createdAt: serverTimestamp(),
    ...data,
  });
  b.set(doc(f, "limits", uid), { lastQuestionAt: serverTimestamp(), lastQuestionId: id }, { merge: true });
  return b;
}

function replyBatch(f: Firestore, uid: string, qid: string, data: Record<string, unknown> = {}) {
  const b = writeBatch(f);
  const reply = doc(collection(f, "questions", qid, "replies"));
  b.set(reply, {
    text: "Your mom",
    createdAt: serverTimestamp(),
    ...data,
  });
  b.set(doc(f, "limits", uid), { lastReplyAt: serverTimestamp() }, { merge: true });
  b.update(doc(f, "questions", qid), { lastReplyId: reply.id });
  return b;
}

/** Sets when a browser last asked and answered, without going through the rules. */
async function seedLimits(uid: string, secondsAgo: number) {
  const at = new Date(Date.now() - secondsAgo * 1000);
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore() as unknown as Firestore, "limits", uid), {
      lastQuestionAt: at,
      lastReplyAt: at,
    }),
  );
}

/** Seeds a question owned by `owner` without going through the rules. */
async function seedQuestion(id = "abcd2345", owner = "owner", open = true) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(f, "questions", id), {
      text: "Who loves me?",
      ownerUid: owner,
      open,
      createdAt: new Date(),
    });
    await setDoc(doc(f, "questions", id, "replies", "r1"), {
      text: "Someone does",
      createdAt: new Date(),
    });
  });
}

describe("questions", () => {
  it("lets a signed-in browser create a question", async () => {
    await assertSucceeds(askBatch(db("alice"), "alice", "abcd2345").commit());
  });

  it("rejects a question without the rate-limit stamp", async () => {
    const f = db("alice");
    await assertFails(
      setDoc(doc(f, "questions", "abcd2345"), {
        text: "Who loves me?",
        ownerUid: "alice",
        open: true,
        createdAt: serverTimestamp(),
      }),
    );
  });

  it("rejects bad questions", async () => {
    const f = db("alice");
    await assertFails(askBatch(f, "alice", "abcd2345", { ownerUid: "bob" }).commit());
    await assertFails(askBatch(f, "alice", "abcd2345", { text: "x".repeat(201) }).commit());
    await assertFails(askBatch(f, "alice", "abcd2345", { text: "   " }).commit());
    await assertFails(askBatch(f, "alice", "abcd2345", { open: false }).commit());
    await assertFails(askBatch(f, "alice", "abcd2345", { extra: 1 }).commit());
    await assertFails(askBatch(f, "alice", "ABCD2345").commit());
    await assertFails(askBatch(anon(), "nobody", "abcd2345").commit());
  });

  it("accepts text up to the limits and nothing past them or of another kind", async () => {
    await assertSucceeds(askBatch(db("a"), "a", "abcd2345", { text: "x".repeat(200) }).commit());
    await assertSucceeds(askBatch(db("b"), "b", "abcd2346", { text: "Hm?" }).commit());
    const f = db("alice");
    for (const text of ["Hm", " Who? ", "", 42, null, ["Who?"], { a: 1 }])
      await assertFails(askBatch(f, "alice", "abcd2347", { text }).commit());
    await assertFails(askBatch(f, "alice", "abcd2347", { createdAt: new Date(0) }).commit());
  });

  it("rejects a question that the rate-limit stamp doesn't name", async () => {
    const f = db("alice");
    const ask = (stamp: object) => {
      const b = writeBatch(f);
      b.set(doc(f, "questions", "abcd2345"), {
        text: "Who loves me?",
        ownerUid: "alice",
        open: true,
        createdAt: serverTimestamp(),
      });
      b.set(doc(f, "limits", "alice"), { lastQuestionAt: serverTimestamp(), ...stamp }, { merge: true });
      return b.commit();
    };
    await assertFails(ask({}));
    await assertFails(ask({ lastQuestionId: "efgh2345" }));
    await assertSucceeds(ask({ lastQuestionId: "abcd2345" }));
  });

  it("can't take over a question that already exists", async () => {
    await seedQuestion();
    await assertFails(askBatch(db("bob"), "bob", "abcd2345").commit());
  });

  it("rate-limits a second question for 30 seconds", async () => {
    const f = db("alice");
    await assertSucceeds(askBatch(f, "alice", "abcd2345").commit());
    await assertFails(askBatch(f, "alice", "efgh2345").commit());
    await seedLimits("alice", 25);
    await assertFails(askBatch(f, "alice", "efgh2345").commit());
    await seedLimits("alice", 31);
    await assertSucceeds(askBatch(f, "alice", "efgh2345").commit());
  });

  it("is readable by anyone, but only the owner can list theirs", async () => {
    await seedQuestion();
    await assertSucceeds(getDoc(doc(anon(), "questions", "abcd2345")));
    await assertSucceeds(
      getDocs(query(collection(db("owner"), "questions"), where("ownerUid", "==", "owner"))),
    );
    await assertFails(getDocs(collection(db("bob"), "questions")));
  });

  it("only the owner can close, and only `open` can change", async () => {
    await seedQuestion();
    await assertFails(updateDoc(doc(db("bob"), "questions", "abcd2345"), { open: false }));
    await assertSucceeds(updateDoc(doc(db("owner"), "questions", "abcd2345"), { open: false }));
    await assertFails(updateDoc(doc(db("owner"), "questions", "abcd2345"), { text: "edited" }));
  });

  it("only the owner can delete it", async () => {
    await seedQuestion();
    await assertFails(deleteDoc(doc(db("bob"), "questions", "abcd2345")));
    await assertSucceeds(deleteDoc(doc(db("owner"), "questions", "abcd2345")));
  });
});

describe("replies", () => {
  it("anyone can read the wall", async () => {
    await seedQuestion();
    await assertSucceeds(getDocs(collection(anon(), "questions", "abcd2345", "replies")));
  });

  it("lets anyone signed in answer anonymously", async () => {
    await seedQuestion();
    await assertSucceeds(replyBatch(db("bob"), "bob", "abcd2345").commit());
  });

  it("rejects replies that identify the author or skip the stamp", async () => {
    await seedQuestion();
    const f = db("bob");
    await assertFails(replyBatch(f, "bob", "abcd2345", { authorUid: "bob" }).commit());
    await assertFails(replyBatch(f, "bob", "abcd2345", { text: "x".repeat(501) }).commit());
    await assertFails(
      setDoc(doc(collection(f, "questions", "abcd2345", "replies")), {
        text: "no stamp",
        createdAt: serverTimestamp(),
      }),
    );
  });

  it("rejects an answer that isn't noted on its question", async () => {
    await seedQuestion();
    const f = db("bob");
    const answer = (note?: string) => {
      const b = writeBatch(f);
      b.set(doc(f, "questions", "abcd2345", "replies", "mine"), {
        text: "Hi",
        createdAt: serverTimestamp(),
      });
      b.set(doc(f, "limits", "bob"), { lastReplyAt: serverTimestamp() }, { merge: true });
      if (note) b.update(doc(f, "questions", "abcd2345"), { lastReplyId: note });
      return b.commit();
    };
    await assertFails(answer());
    await assertFails(answer("other"));
    await assertSucceeds(answer("mine"));
  });

  it("lets nobody change a question under cover of answering it", async () => {
    await seedQuestion();
    const f = db("bob");
    const question = doc(f, "questions", "abcd2345");
    // No answer comes with it, or one that was already there.
    await assertFails(updateDoc(question, { lastReplyId: "made-up" }));
    await assertFails(updateDoc(question, { lastReplyId: "r1" }));
    for (const extra of [{ open: false }, { text: "Changed" }, { ownerUid: "bob" }]) {
      const b = writeBatch(f);
      b.set(doc(question, "replies", "mine"), { text: "Hi", createdAt: serverTimestamp() });
      b.set(doc(f, "limits", "bob"), { lastReplyAt: serverTimestamp() }, { merge: true });
      b.update(question, { lastReplyId: "mine", ...extra });
      await assertFails(b.commit());
    }
  });

  it("the asker can still close and reopen a question that has answers", async () => {
    await seedQuestion();
    await assertSucceeds(replyBatch(db("bob"), "bob", "abcd2345").commit());
    const question = doc(db("owner"), "questions", "abcd2345");
    await assertSucceeds(updateDoc(question, { open: false }));
    await assertFails(replyBatch(db("carol"), "carol", "abcd2345").commit());
    await assertSucceeds(updateDoc(question, { open: true }));
    await assertSucceeds(replyBatch(db("carol"), "carol", "abcd2345").commit());
  });

  it("stores nothing that links an answer to who wrote it", async () => {
    await seedQuestion();
    await assertSucceeds(replyBatch(db("bob"), "bob", "abcd2345").commit());
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      const limits = await getDoc(doc(f, "limits", "bob"));
      expect(Object.keys(limits.data()!)).toEqual(["lastReplyAt"]);
      const question = await getDoc(doc(f, "questions", "abcd2345"));
      expect(JSON.stringify(question.data())).not.toContain("bob");
    });
  });

  it("rejects replies to closed or missing questions", async () => {
    await seedQuestion("abcd2345", "owner", false);
    await assertFails(replyBatch(db("bob"), "bob", "abcd2345").commit());
    await assertFails(replyBatch(db("bob"), "bob", "zzzz2345").commit());
  });

  it("allows the next answer after 10 seconds", async () => {
    await seedQuestion();
    const f = db("bob");
    await seedLimits("bob", 6);
    await assertFails(replyBatch(f, "bob", "abcd2345").commit());
    await seedLimits("bob", 11);
    await assertSucceeds(replyBatch(f, "bob", "abcd2345").commit());
  });

  it("rate-limits one browser but not another", async () => {
    await seedQuestion();
    await assertSucceeds(replyBatch(db("bob"), "bob", "abcd2345").commit());
    await assertFails(replyBatch(db("bob"), "bob", "abcd2345").commit());
    await assertSucceeds(replyBatch(db("carol"), "carol", "abcd2345").commit());
  });

  it("only the question owner can delete an answer; nobody can edit one", async () => {
    await seedQuestion();
    await assertFails(deleteDoc(doc(db("bob"), "questions", "abcd2345", "replies", "r1")));
    await assertFails(
      updateDoc(doc(db("owner"), "questions", "abcd2345", "replies", "r1"), { text: "edited" }),
    );
    await assertSucceeds(deleteDoc(doc(db("owner"), "questions", "abcd2345", "replies", "r1")));
  });
});

it("the app can ask whether these rules are published, and not write there", async () => {
  await assertSucceeds(getDoc(doc(anon(), "meta", "rules")));
  await assertFails(setDoc(doc(db("alice"), "meta", "rules"), { a: 1 }));
  await assertFails(getDoc(doc(anon(), "meta", "other")));
});

it("nothing else in the database can be read or written", async () => {
  await assertFails(getDoc(doc(db("alice"), "secrets", "x")));
  await assertFails(setDoc(doc(db("alice"), "secrets", "x"), { a: 1 }));
  await assertFails(getDocs(collection(db("alice"), "limits")));
});

describe("limits", () => {
  it("are private to each browser and can't be backdated", async () => {
    await assertSucceeds(
      setDoc(doc(db("alice"), "limits", "alice"), { lastReplyAt: serverTimestamp() }),
    );
    await assertFails(getDoc(doc(db("bob"), "limits", "alice")));
    await assertFails(setDoc(doc(db("bob"), "limits", "bob"), { lastReplyAt: new Date(0) }));
  });

  it("can't be deleted, written for someone else, or used to store other things", async () => {
    await seedLimits("alice", 60);
    const mine = doc(db("alice"), "limits", "alice");
    await assertFails(deleteDoc(mine));
    await assertFails(setDoc(doc(db("bob"), "limits", "alice"), { lastReplyAt: serverTimestamp() }));
    await assertFails(setDoc(mine, { note: "x" }, { merge: true }));
    await assertFails(setDoc(mine, { lastQuestionId: "abcd2345" }, { merge: true }));
    await assertFails(
      setDoc(mine, { lastQuestionAt: serverTimestamp(), lastQuestionId: "x".repeat(900) }, { merge: true }),
    );
  });
});

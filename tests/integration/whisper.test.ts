// The app's own database code (src/lib/whisper.ts) against the Firestore emulator
// and the security rules. Runs with the rules tests: pnpm test:rules
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, writeBatch, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Question } from "../../src/lib/whisper";

const current = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/lib/firestore", () => ({ firestore: () => current.db }));

// The rules are published by hand, separately from the app. earlier.rules is the
// version before writes named what they add, so the app has to work with both.
describe.each([
  ["the rules in this repository", "firestore.rules", "demo-whisperbox-now"],
  ["the rules before them", "tests/integration/earlier.rules", "demo-whisperbox-earlier"],
])("with %s", (_, file, projectId) => {
  let env: RulesTestEnvironment;
  let whisper: typeof import("../../src/lib/whisper");

  beforeAll(async () => {
    // A fresh copy, because the app remembers which rules it found.
    vi.resetModules();
    whisper = await import("../../src/lib/whisper");
    env = await initializeTestEnvironment({
      projectId,
      firestore: { rules: readFileSync(file, "utf8"), host: "127.0.0.1", port: 8080 },
    });
  });
  afterAll(() => env.cleanup());
  beforeEach(() => env.clearFirestore());

  /** Runs the app's code as this browser. */
  function as<T>(uid: string, run: () => T) {
    current.db = env.authenticatedContext(uid).firestore();
    return run();
  }

  /** Looks at or changes the database without the rules. */
  async function admin<T>(run: (db: Firestore) => Promise<T>) {
    let result: T;
    await env.withSecurityRulesDisabled(async (ctx) => {
      result = await run(ctx.firestore() as unknown as Firestore);
    });
    return result!;
  }

  const answersTo = (id: string) =>
    admin(async (db) => (await getDocs(collection(db, "questions", id, "replies"))).docs.map((d) => d.data()));

  /** Waits until a listener reports what the test is looking for. */
  function first<T>(watch: (onData: (value: T) => void, onError: (e: Error) => void) => () => void, ok: (v: T) => boolean) {
    return new Promise<T>((resolve, reject) => {
      const stop = watch((v) => {
        if (!ok(v)) return;
        setTimeout(() => stop());
        resolve(v);
      }, reject);
    });
  }

  it("asks, answers and reads back what was written", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "  Who?\n\n\n\nMe  "));
    await as("friend", () => whisper.addReply("friend", id, "You\n\n\n\n\nyes"));

    const question = await as("friend", () =>
      first<Question | null>((ok, bad) => whisper.watchQuestion(id, ok, bad, () => {}), (q) => !!q),
    );
    expect(question).toMatchObject({ id, text: "Who?\n\nMe", ownerUid: "asker", open: true });
    const [answer] = await answersTo(id);
    expect(answer.text).toBe("You\n\nyes");
    expect(Object.keys(answer).sort()).toEqual(["createdAt", "text"]);
  });

  it("knows which rules are published", async () => {
    expect(await as("asker", () => whisper.rulesWantNames())).toBe(file === "firestore.rules");
  });

  it("refuses a second answer straight away and saves nothing", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "Once?"));
    await as("friend", () => whisper.addReply("friend", id, "one"));
    await expect(as("friend", () => whisper.addReply("friend", id, "two"))).rejects.toMatchObject({
      code: "permission-denied",
    });
    expect((await answersTo(id)).map((a) => a.text)).toEqual(["one"]);
  });

  it("keeps every answer when many people send at the same moment", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "Everyone at once?"));
    const people = Array.from({ length: 12 }, (_, i) => `person${i}`);
    await Promise.all(people.map((p) => as(p, () => whisper.addReply(p, id, `from ${p}`))));
    expect((await answersTo(id)).map((a) => a.text).sort()).toEqual(people.map((p) => `from ${p}`).sort());
    expect(await as("asker", () => whisper.countReplies(id))).toBe(12);
  }, 40_000);

  it("refuses answers to closed and deleted questions", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "Still open?"));
    await as("asker", () => whisper.setQuestionOpen(id, false));
    await expect(as("friend", () => whisper.addReply("friend", id, "late"))).rejects.toThrow();
    await as("asker", () => whisper.deleteQuestion(id));
    await expect(as("friend", () => whisper.addReply("friend", id, "later"))).rejects.toThrow();
    expect(await answersTo(id)).toEqual([]);
  });

  it("only the asker can close or delete, and deleting leaves nothing behind", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "Mine?"));
    // More than the 400 answers that go into one batch.
    await admin(async (db) => {
      const batch = writeBatch(db);
      for (let i = 0; i < 450; i++)
        batch.set(doc(db, "questions", id, "replies", `r${i}`), { text: `${i}`, createdAt: new Date(i) });
      await batch.commit();
    });
    await expect(as("friend", () => whisper.setQuestionOpen(id, false))).rejects.toThrow();
    await expect(as("friend", () => whisper.deleteReply(id, "r1"))).rejects.toThrow();
    await expect(as("friend", () => whisper.deleteQuestion(id))).rejects.toThrow();

    await as("asker", () => whisper.deleteQuestion(id));
    expect(await answersTo(id)).toEqual([]);
    expect(await admin(async (db) => (await getDoc(doc(db, "questions", id))).exists())).toBe(false);
  }, 60_000);

  it("reads a wall one page at a time, newest first", async () => {
    const id = await as("asker", () => whisper.createQuestion("asker", "Many?"));
    await admin((db) =>
      Promise.all(
        [1, 2, 3].map((n) =>
          setDoc(doc(db, "questions", id, "replies", `r${n}`), { text: `${n}`, createdAt: new Date(n * 1000) }),
        ),
      ),
    );
    const page = (max: number) =>
      as("asker", () =>
        first<{ texts: string[]; older: boolean }>(
          (ok, bad) => whisper.watchReplies(id, max, (r, older) => ok({ texts: r.map((x) => x.text), older }), bad),
          (v) => v.texts.length === max,
        ),
      );
    expect(await page(2)).toEqual({ texts: ["3", "2"], older: true });
    expect(await page(3)).toEqual({ texts: ["3", "2", "1"], older: false });
  });

  it("lists only this browser's questions, newest first", async () => {
    await admin(async (db) => {
      const q = (id: string, ownerUid: string, at: number) =>
        setDoc(doc(db, "questions", id), { text: id, ownerUid, open: true, createdAt: new Date(at) });
      await q("aaaa2222", "asker", 1000);
      await q("bbbb2222", "asker", 2000);
      await q("cccc2222", "someone", 3000);
    });
    const mine = await as("asker", () =>
      first<Question[]>((ok, bad) => whisper.watchMyQuestions("asker", ok, bad), (qs) => qs.length > 0),
    );
    expect(mine.map((q) => q.id)).toEqual(["bbbb2222", "aaaa2222"]);
  });
});

it("a page that stays open while the new rules are published can send again on the next try", async () => {
  vi.resetModules();
  const whisper = await import("../../src/lib/whisper");
  const start = (file: string) =>
    initializeTestEnvironment({
      projectId: "demo-whisperbox-switch",
      firestore: { rules: readFileSync(file, "utf8"), host: "127.0.0.1", port: 8080 },
    });
  const before = await start("tests/integration/earlier.rules");
  current.db = before.authenticatedContext("early").firestore();
  await whisper.createQuestion("early", "Before?");

  const after = await start("firestore.rules");
  current.db = after.authenticatedContext("late").firestore();
  await expect(whisper.createQuestion("late", "During?")).rejects.toMatchObject({ code: "permission-denied" });
  await expect(whisper.createQuestion("late", "After?")).resolves.toHaveLength(8);
  await after.clearFirestore();
  await Promise.all([before.cleanup(), after.cleanup()]);
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOME_IDEAS, IDEA_GROUPS } from "../../src/lib/ideas";
import { answersLabel } from "../../src/lib/labels";
import {
  ID_ALPHABET,
  ID_PATTERN,
  QUESTION_COOLDOWN_SECONDS,
  QUESTION_MAX,
  QUESTION_MIN,
  REPLY_COOLDOWN_SECONDS,
  REPLY_MAX,
} from "../../src/lib/limits";
import { pageMetadata } from "../../src/lib/metadata";
import { canDraw } from "../../src/lib/og";

it("the limits in the app are the ones in firestore.rules", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  expect(rules).toContain(`validText(request.resource.data.text, ${QUESTION_MAX})`);
  expect(rules).toContain(`request.resource.data.text.size() >= ${QUESTION_MIN}`);
  expect(rules).toContain(`validText(request.resource.data.text, ${REPLY_MAX})`);
  expect(rules).toContain(`lastQuestionAt + duration.value(${QUESTION_COOLDOWN_SECONDS}, 's')`);
  expect(rules).toContain(`lastReplyAt + duration.value(${REPLY_COOLDOWN_SECONDS}, 's')`);
  expect(rules).toContain(`questionId.matches('${ID_PATTERN.source}')`);
});

it("every character used in question ids is one the rules accept", () => {
  for (const c of ID_ALPHABET) expect(c.repeat(8)).toMatch(ID_PATTERN);
});

describe("question ideas", () => {
  const all = IDEA_GROUPS.flatMap((g) => g.questions);

  it("can all be asked as they are, and none is there twice", () => {
    for (const q of [...all, ...HOME_IDEAS]) {
      expect(q.length).toBeGreaterThanOrEqual(QUESTION_MIN);
      expect(q.length).toBeLessThanOrEqual(QUESTION_MAX);
    }
    expect(new Set(all).size).toBe(all.length);
  });

  it("have a unique link for each group", () => {
    expect(new Set(IDEA_GROUPS.map((g) => g.slug)).size).toBe(IDEA_GROUPS.length);
  });
});

it("labels numbers of answers", () => {
  expect(answersLabel(0)).toBe("0 answers");
  expect(answersLabel(1)).toBe("1 answer");
  expect(answersLabel(1, true)).toBe("1+ answers");
  expect(answersLabel(60, true)).toBe("60+ answers");
});

it("knows which text the preview image can draw", () => {
  expect(canDraw("Who loves me? ¿Quién? Ça va 👍")).toBe(true);
  expect(canDraw("Mixed: آپ")).toBe(false);
  expect(canDraw("तुम कैसे हो?")).toBe(false);
});

it("page metadata names the page itself, not the home page", () => {
  const m = pageMetadata({ title: "Ideas", description: "d", path: "/ideas" });
  expect(m.alternates?.canonical).toBe("/ideas");
  expect(m.openGraph).toMatchObject({ title: "Ideas", url: "/ideas" });
  expect(pageMetadata({ title: "T", description: "d", path: "/", absoluteTitle: true }).title).toEqual({
    absolute: "T",
  });
});

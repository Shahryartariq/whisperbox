import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { customAlphabet } from "nanoid";
import { ID_ALPHABET } from "../../src/lib/limits";

export const PROJECT = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-whisperbox";
export const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
export const EMULATOR = "http://127.0.0.1:8080/v1";
// The emulator treats this token as an administrator, so tests can add data
// without waiting for the rate limits. It means nothing outside the emulator.
export const ADMIN = { Authorization: "Bearer owner" };

/** Asks a question through the page, and ends up on its wall. */
export async function ask(page: Page, text: string) {
  await page.goto("/");
  await page.getByLabel("Your question", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Create my link" }).click();
  await expect(page.getByText("Your link is ready. Share it anywhere.")).toBeVisible();
  const link = await page.getByLabel("Share link").inputValue();
  return { link, id: link.split("/").pop()! };
}

/** Adds "Seeded answer 1." (the oldest) to "Seeded answer <count>.", a minute apart. */
export async function addAnswers(request: APIRequestContext, id: string, count: number) {
  const start = Date.now() - count * 60_000;
  const res = await request.post(`${EMULATOR}/${DOCS}:commit`, {
    headers: ADMIN,
    data: {
      writes: Array.from({ length: count }, (_, i) => ({
        update: {
          name: `${DOCS}/questions/${id}/replies/seed${i + 1}`,
          fields: {
            text: { stringValue: `Seeded answer ${i + 1}.` },
            createdAt: { timestampValue: new Date(start + i * 60_000).toISOString() },
          },
        },
      })),
    },
  });
  expect(res.ok()).toBe(true);
}

export async function addQuestion(
  request: APIRequestContext,
  id: string,
  text: string,
  { ownerUid = "someone-else", createdAt = new Date() } = {},
) {
  const res = await request.patch(`${EMULATOR}/${DOCS}/questions/${id}`, {
    headers: ADMIN,
    data: {
      fields: {
        text: { stringValue: text },
        ownerUid: { stringValue: ownerUid },
        open: { booleanValue: true },
        createdAt: { timestampValue: createdAt.toISOString() },
      },
    },
  });
  expect(res.ok()).toBe(true);
}

/** A question by someone else, with an id of its own, so nothing is left over from an earlier run. */
export async function otherQuestion(request: APIRequestContext, text: string) {
  const id = customAlphabet(ID_ALPHABET, 8)();
  await addQuestion(request, id, text);
  return id;
}

/** The texts of all answers in the database. */
export async function answersInDatabase(request: APIRequestContext, id: string): Promise<string[]> {
  const res = await request.get(`${EMULATOR}/${DOCS}/questions/${id}/replies?pageSize=300`, { headers: ADMIN });
  const { documents = [] } = await res.json();
  return documents.map((d: { fields: { text: { stringValue: string } } }) => d.fields.text.stringValue);
}

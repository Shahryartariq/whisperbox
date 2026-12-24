import { devices, expect, test } from "@playwright/test";
import { addAnswers, addQuestion, ADMIN, ask, DOCS, EMULATOR } from "./helpers";

// Flows that broke for real people: weak connections, touch screens, long or
// right-to-left text, and busy walls. Runs against the emulators (`pnpm test:e2e`).

test("a question typed while the page is still loading is kept", async ({ page }) => {
  await page.route(/_next\/static\/.*\.js/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const box = page.getByLabel("Your question", { exact: true });
  await box.fill("Typed on a slow phone");
  await expect(page.getByRole("button", { name: "Create my link" })).toBeEnabled({ timeout: 30_000 });
  await expect(box).toHaveValue("Typed on a slow phone");
});

test("coming back to the home page keeps an edited idea", async ({ page }) => {
  await page.goto("/ideas");
  await page.getByRole("link", { name: "Ask this: Describe me in three words" }).click();
  const box = page.getByLabel("Your question", { exact: true });
  await expect(box).toHaveValue("Describe me in three words");
  await box.fill("Describe me in four words");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await page.goBack();
  await expect(box).toHaveValue("Describe me in four words");
});

test("without a connection to the database, a question isn't called deleted", async ({ page, request }) => {
  await addQuestion(request, "weak2345", "Can you hear me?");
  await page.route("http://127.0.0.1:8080/**", (route) => route.abort());
  await page.goto("/q/weak2345");
  await expect(page.getByText("Can't reach Whisperbox right now.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can you hear me?");
  await expect(page.getByText("This question was deleted.")).toHaveCount(0);
  await expect(page.getByText("No answers yet.")).toHaveCount(0);

  await page.unroute("http://127.0.0.1:8080/**");
  await expect(page.getByText("No answers yet. Yours can be the first.")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText("Can't reach Whisperbox right now.")).toHaveCount(0);
});

test("long words, line breaks and Urdu display properly on a phone", async ({ browser, request }) => {
  await addQuestion(request, "wayd2345", `First line\nSecond line ${"w".repeat(80)}`);
  await addQuestion(request, "urdu2345", "آپ میرے بارے میں کیا سوچتے ہیں؟");
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await ctx.newPage();
  const heading = page.getByRole("heading", { level: 1 });

  await page.goto("/q/wayd2345");
  await expect(page.getByLabel("Your answer")).toBeVisible();
  expect(await heading.innerText()).toContain("First line\nSecond line");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.goto("/q/urdu2345");
  await expect(heading).toHaveCSS("direction", "rtl");
  await ctx.close();
});

test("on a touch screen the asker can see the button that deletes an answer", async ({ browser, request }) => {
  const { viewport, userAgent, hasTouch, isMobile } = devices["iPad (gen 7)"];
  const ctx = await browser.newContext({ viewport, userAgent, hasTouch, isMobile });
  const page = await ctx.newPage();
  const { id } = await ask(page, "Does this work on a tablet?");
  await addAnswers(request, id, 1);
  const remove = page.getByRole("button", { name: "Delete this answer" });
  await expect(remove).toHaveCSS("opacity", "1");
  await remove.tap();
  await page.getByRole("button", { name: "Confirm: delete this answer" }).tap();
  await expect(page.getByText("Seeded answer 1.")).toHaveCount(0);
  await ctx.close();
});

test("a busy wall shows older answers, and deleting the question removes all of them", async ({ page, request }) => {
  const { id } = await ask(page, "What do 320 people think?");
  await addAnswers(request, id, 320);
  // The real number, although only the newest 60 are loaded.
  await expect(page.getByText("320 answers", { exact: true })).toBeVisible();
  await expect(page.getByText("Seeded answer 261.", { exact: true })).toBeVisible();
  await expect(page.getByText("Seeded answer 260.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Show older answers" }).click();
  await expect(page.getByText("Seeded answer 141.", { exact: true })).toBeVisible();
  await expect(page.getByText("Seeded answer 1.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Show older answers" }).click();
  await expect(page.getByText("Seeded answer 1.", { exact: true })).toBeVisible();
  await expect(page.getByText("320 answers", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show older answers" })).toHaveCount(0);

  // The home page says which question has something to read.
  await page.goto("/");
  await expect(page.getByRole("link", { name: /What do 320 people think\?.*320 answers · Open/ })).toBeVisible();

  await page.getByRole("link", { name: /What do 320 people think\?/ }).click();
  await page.getByRole("button", { name: "Delete question" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  const left = await request.get(`${EMULATOR}/${DOCS}/questions/${id}/replies`, { headers: ADMIN });
  expect((await left.json()).documents ?? []).toEqual([]);

  // Back doesn't lead to the question that's gone. (Next.js keeps earlier pages
  // in the document but hidden, so check what's visible.)
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Ask anything/);
});

test("a closed question without answers doesn't invite new ones", async ({ page, browser }) => {
  const { link } = await ask(page, "Too late to answer?");
  await page.getByRole("button", { name: "Stop taking answers" }).click();
  await expect(page.getByText("Closed. People with the link can read")).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await expect(visitor.getByText("This question closed without any answers.")).toBeVisible();
  await expect(visitor.getByText("Yours can be the first.")).toHaveCount(0);
});

test("a wrong address and a wrong question link say different things", async ({ page }) => {
  const res = await page.goto("/about-us");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("This page doesn't exist.")).toBeVisible();
  await page.goto("/q/zzzz2345");
  await expect(page.getByText("There's no question at this link.")).toBeVisible();
});

test("link previews: short-lived cache, and a readable card for Urdu", async ({ request }) => {
  await addQuestion(request, "prev2345", "Who will win?");
  await addQuestion(request, "prev2346", "آپ میرے بارے میں کیا سوچتے ہیں؟");
  await addQuestion(request, "prev2347", "کیا آپ خوش ہیں؟");
  const image = async (id: string) => {
    const html = await (await request.get(`/q/${id}`)).text();
    const url = html.match(/property="og:image" content="([^"]+)"/)![1];
    const res = await request.get(new URL(url).pathname + new URL(url).search);
    expect(res.status()).toBe(200);
    return res;
  };
  const latin = await image("prev2345");
  expect(latin.headers()["cache-control"]).toContain("s-maxage=3600");
  // Both Urdu questions get the same general card instead of broken letters.
  const [one, two] = [await (await image("prev2346")).body(), await (await image("prev2347")).body()];
  expect(one.equals(two)).toBe(true);
  expect(one.equals(await latin.body())).toBe(false);
});

test("the question page has no serious accessibility problems", async ({ page, request }) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const { id } = await ask(page, "Is this page accessible?");
  await addAnswers(request, id, 2);
  await expect(page.getByText("2 answers", { exact: true })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => v.id)).toEqual([]);
});

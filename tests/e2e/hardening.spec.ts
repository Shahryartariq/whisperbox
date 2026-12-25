import { expect, test, type Page } from "@playwright/test";
import { addAnswers, addQuestion, ADMIN, answersInDatabase, ask, DOCS, EMULATOR, otherQuestion } from "./helpers";

// Unhappy paths, keyboard and screen-reader use. Runs against the emulators
// (`pnpm test:e2e`).

const SIGN_UP = "**/accounts:signUp**";
const answerBox = (page: Page) => page.getByLabel("Your answer", { exact: true });
const questionBox = (page: Page) => page.getByLabel("Your question", { exact: true });
const send = (page: Page) => page.getByRole("button", { name: "Send anonymously" });

test("reading creates no account; writing does", async ({ page, request }) => {
  const id = await otherQuestion(request, "Just looking?");
  await addAnswers(request, id, 1);
  const signUps: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("accounts:signUp")) signUps.push(r.url());
  });
  await page.goto("/");
  await page.goto(`/q/${id}`);
  await expect(page.getByText("Seeded answer 1.")).toBeVisible();
  await expect(answerBox(page)).toBeVisible();
  expect(signUps).toEqual([]);

  await answerBox(page).fill("Now I'm writing");
  await send(page).click();
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible();
  expect(signUps).toHaveLength(1);
});

test("when a network has used up its new accounts, the page says so and keeps the answer", async ({ page, request }) => {
  const id = await otherQuestion(request, "Is the whole class here?");
  await page.route(SIGN_UP, (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: 400, message: "TOO_MANY_ATTEMPTS_TRY_LATER : Too many attempts." } },
    }),
  );
  await page.goto(`/q/${id}`);
  await answerBox(page).fill("Yes, all forty of us");
  await send(page).click();
  await expect(page.getByText("Too many people on your network")).toBeVisible();
  await expect(answerBox(page)).toHaveValue("Yes, all forty of us");

  await page.unroute(SIGN_UP);
  await send(page).click();
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible();
});

test("a slow sign-in delays the first answer but doesn't lose it", async ({ page, request }) => {
  const id = await otherQuestion(request, "Anyone there?");
  await page.route(SIGN_UP, async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
  });
  await page.goto(`/q/${id}`);
  await answerBox(page).fill("Eventually");
  await send(page).click();
  await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible();
  expect(await answersInDatabase(request, id)).toEqual(["Eventually"]);
});

test("the very first answer waits when the connection drops before it's sent", async ({ browser, request }) => {
  const id = await otherQuestion(request, "In a tunnel?");
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  // No account yet, and no way to get one.
  await page.route(SIGN_UP, (route) => route.abort("internetdisconnected"));
  await page.goto(`/q/${id}`);
  const refused = page.waitForEvent("requestfailed", (r) => r.url().includes("accounts:signUp"));
  await answerBox(page).fill("Yes");
  await refused;
  await ctx.setOffline(true);
  await send(page).click();
  await expect(page.getByText("Waiting for your internet connection.")).toBeVisible({ timeout: 15_000 });
  await page.unroute(SIGN_UP);
  await ctx.setOffline(false);
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

test("text that nobody can see can't be sent", async ({ page, request }) => {
  const id = await otherQuestion(request, "Say something?");
  await page.goto(`/q/${id}`);
  await expect(answerBox(page)).toBeVisible();
  for (const text of ["   \n ", "\u200b\u200b\u200b", "\u3164\u3164"]) {
    await answerBox(page).fill(text);
    await expect(send(page)).toBeDisabled();
  }
  await answerBox(page).fill("\u200bHi");
  await expect(send(page)).toBeEnabled();

  await page.goto("/");
  await questionBox(page).fill("\u3164\u3164\u3164\u3164");
  await expect(page.getByText("Write at least 3 characters.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create my link" })).toBeDisabled();
});

test("closing the page while an answer is waiting asks first", async ({ browser, request }) => {
  const id = await otherQuestion(request, "Are you leaving?");
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/q/${id}`);
  const signedIn = page.waitForResponse((r) => r.url().includes("accounts:signUp") && r.request().method() === "POST");
  await answerBox(page).fill("Not yet");
  await signedIn;
  await ctx.setOffline(true);
  await send(page).click();
  await expect(page.getByRole("button", { name: "Sending…" })).toBeVisible();
  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();

  // Once it's sent, nothing holds the page back.
  await ctx.setOffline(false);
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible({ timeout: 30_000 });
  const closed = page.waitForEvent("close");
  await page.close({ runBeforeUnload: true });
  await closed;
  await ctx.close();
});

test("sending twice in a row makes one question and one answer", async ({ page, browser, request }) => {
  await page.goto("/");
  await questionBox(page).fill("Only once?");
  await questionBox(page).press("Control+Enter");
  await questionBox(page).press("Control+Enter");
  await expect(page.getByText("Your link is ready. Share it anywhere.")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/q/${id}`);
  await answerBox(visitor).fill("Once");
  await answerBox(visitor).press("Control+Enter");
  await answerBox(visitor).press("Control+Enter");
  await expect(visitor.getByText("Sent. Your answer is on the wall")).toBeVisible();
  expect(await answersInDatabase(request, id)).toEqual(["Once"]);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Only once\?/ })).toHaveCount(1);
});

test("when the database refuses an answer, the text stays and the wait is shown", async ({ page, request }) => {
  const id = await otherQuestion(request, "Too fast?");
  await page.goto(`/q/${id}`);
  await answerBox(page).fill("First");
  await send(page).click();
  await expect(page.getByText("Sent. Your answer is on the wall")).toBeVisible();
  // The countdown is only a courtesy: without it the rules still say no.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await answerBox(page).fill("Second");
  await send(page).click();
  await expect(page.getByText("You're sending answers too quickly.")).toBeVisible();
  await expect(answerBox(page)).toHaveValue("Second");
  await expect(page.getByRole("button", { name: /Send another in \d+s/ })).toBeVisible();
  expect(await answersInDatabase(request, id)).toEqual(["First"]);
});

test("impossible question links end on a clear page", async ({ page }) => {
  for (const id of ["ABCD2345", "a", "a".repeat(500), "%F0%9F%98%80", "abcd234%3Cb%3E"]) {
    await page.goto(`/q/${id}`);
    await expect(page.getByText("There's no question at this link.")).toBeVisible();
  }
});

test("code in an answer is shown as text", async ({ page, request }) => {
  const id = await otherQuestion(request, "<b>Bold?</b>");
  await page.goto(`/q/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("<b>Bold?</b>");
  const text = "<img src=x onerror=\"document.title='hacked'\"><script>document.title='hacked'</script>";
  await answerBox(page).fill(text);
  await send(page).click();
  await expect(page.getByRole("listitem").filter({ hasText: "onerror" })).toContainText(text);
  expect(await page.title()).not.toBe("hacked");
});

test("keyboard: the question box shows its focus, and deleting never loses it", async ({ page, request }) => {
  await page.goto("/");
  await questionBox(page).focus();
  await expect(questionBox(page)).toHaveCSS("outline-style", "solid");
  // Dark on the light paper. The pink used elsewhere is hard to see there.
  const ink = await page.locator(".slip").first().evaluate((slip) => getComputedStyle(slip).color);
  await expect(questionBox(page)).toHaveCSS("outline-color", ink);

  const { id } = await ask(page, "Can you use this without a mouse?");
  await addAnswers(request, id, 2);

  // An answer: Escape changes your mind, a second Enter deletes.
  const remove = page.getByRole("button", { name: "Delete this answer" }).first();
  const confirm = page.getByRole("button", { name: "Confirm: delete this answer" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(page.getByText("2 answers", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 answer", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Delete this answer" })).toBeFocused();

  // The question: focus goes to the safe choice, and back when you take it.
  const start = page.getByRole("button", { name: "Delete question" });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // Cancel
  await expect(start).toBeFocused();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can you use this without a mouse?");
});

test("screen readers: the count describes the box, and new answers are announced", async ({ page, browser }) => {
  const { link } = await ask(page, "Can you hear this?");
  await expect(page.getByRole("status").filter({ hasText: "0 answers" })).toBeVisible();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await answerBox(visitor).fill("Yes");
  await expect(answerBox(visitor)).toHaveAccessibleDescription("3/500 characters");
  await expect(visitor.locator("#answer-count")).not.toHaveAttribute("aria-live");
  await answerBox(visitor).fill("x".repeat(500));
  await expect(visitor.getByRole("status").filter({ hasText: "reached the limit of 500" })).toHaveCount(1);
  await answerBox(visitor).fill("Loud and clear");
  await send(visitor).click();
  await expect(page.getByRole("status").filter({ hasText: "1 answer" })).toBeVisible();
});

test("the button that deletes an answer is big enough and doesn't cover the text", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { id } = await ask(page, "Room for the button?");
  await addAnswers(request, id, 1);
  // Each slip has its own small tilt, and the box around tilted text is wider than the text.
  await page.addStyleTag({ content: ".slip { transform: none !important; animation: none !important; }" });
  const button = (await page.getByRole("button", { name: "Delete this answer" }).boundingBox())!;
  const text = (await page.getByText("Seeded answer 1.").boundingBox())!;
  expect(button.width).toBeGreaterThanOrEqual(24);
  expect(button.height).toBeGreaterThanOrEqual(24);
  expect(text.x + text.width).toBeLessThanOrEqual(button.x);
});

test("a question page doesn't jump while its answers load", async ({ browser, request }) => {
  const id = await otherQuestion(request, "Does this hold still?");
  await addAnswers(request, id, 12);
  const page = await (await browser.newContext({ viewport: { width: 412, height: 823 } })).newPage();
  await page.addInitScript(() => {
    const seen = { total: 0 };
    Object.assign(window, { seen });
    new PerformanceObserver((list) => {
      for (const shift of list.getEntries()) seen.total += (shift as PerformanceEntry & { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(`/q/${id}`);
  await expect(page.getByRole("listitem")).toHaveCount(12);
  await expect(answerBox(page)).toBeVisible();
  const shifted = await page.evaluate(
    () =>
      new Promise<number>((resolve) =>
        // Two frames, so the last shift has been reported.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve((window as unknown as { seen: { total: number } }).seen.total)),
        ),
      ),
  );
  // Google counts anything above 0.1 as a page that jumps.
  expect(shifted).toBeLessThan(0.1);
});

test("a long list of questions starts with the newest ten, and counts keep up", async ({ page, browser, request }) => {
  const { id } = await ask(page, "The newest one?");
  const mine = await (await request.get(`${EMULATOR}/${DOCS}/questions/${id}`, { headers: ADMIN })).json();
  const ownerUid = mine.fields.ownerUid.stringValue;
  for (let i = 0; i < 11; i++) {
    await addQuestion(request, `${id.slice(0, 7)}${"abcdefghjkm"[i] === id[7] ? "z" : "abcdefghjkm"[i]}`, `Earlier question ${i + 1}?`, {
      ownerUid,
      createdAt: new Date(Date.now() - (i + 1) * 86_400_000),
    });
  }
  await page.goto("/");
  const list = page.getByRole("region", { name: "Your questions" });
  await expect(list.getByRole("link")).toHaveCount(10);
  await expect(list.getByRole("link").first()).toHaveText(/The newest one\?.*0 answers · Open/);
  await list.getByRole("button", { name: "Show all 12" }).click();
  await expect(list.getByRole("link")).toHaveCount(12);
  await list.getByRole("button", { name: "Show the newest 10" }).click();
  await expect(list.getByRole("link")).toHaveCount(10);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/q/${id}`);
  await answerBox(visitor).fill("Here's one");
  await send(visitor).click();
  await expect(visitor.getByText("Sent. Your answer is on the wall")).toBeVisible();
  await expect(list.getByRole("link").first()).toHaveText(/The newest one\?.*1 answer · Open/);
});

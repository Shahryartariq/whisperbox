# Audit, 2026-12-24

A critical pass over the whole app, starting from `main` at `f581a3c`. Locations refer to that commit.

Severity: **critical** (data loss or the app is unusable), **high** (many people hit it, or a protection doesn't hold), **medium** (some people hit it, or it costs money or time), **low** (small or rare).

## What the app is

Whisperbox is for people who want honest answers from friends, classmates or followers. You write a question, share its link, and read anonymous answers as they arrive. Nobody signs up: the browser gets an anonymous Firebase account, which is only used to let the asker manage their question and to limit how often one browser can post.

**Flows:** ask a question (typed, from an idea chip, or from `/ideas`), share the link (copy, WhatsApp, device share sheet), answer, read the wall live, close and reopen a question, delete an answer, delete a question, find your questions again on the home page, report a question, preview a link in a chat app, and the error states of each (offline, slow, wrong link, deleted, closed, rate limited).

**How to run it:** `pnpm dev`, or `pnpm build && pnpm start`. Tests: `pnpm test:unit`, and `pnpm test:rules` and `pnpm test:e2e` on the Firebase emulators (Java needed).

## Baseline (before any change)

| Check | Result |
|---|---|
| Install from the lockfile, lint, typecheck, build | pass |
| Rules tests | 14 pass |
| End-to-end tests | 19 pass |
| Unit tests, integration tests | none exist |
| `pnpm audit --prod` | no known vulnerabilities |
| `pnpm audit` (with dev tools) | 29 (22 high, 6 moderate, 1 low) |

Nothing failed before the audit, so every finding below is something the existing checks didn't see.

## Findings

### Broken flows

| Id | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| F1 | high | `src/lib/use-anon-user.ts:38` | Every visitor gets an anonymous account as soon as a page opens, even to read. Firebase limits how many accounts one network can create per hour, so a class or hostel on one Wi-Fi can use it up just by opening a link. After that nobody there can answer. | Create the account when somebody starts writing. Reading needs none. |
| F2 | medium | `src/lib/use-anon-user.ts:7` | When that limit is hit, the page blames the person's internet connection. | Say what happened and what helps. |
| F3 | medium | `src/components/reply-form.tsx:18`, `src/components/ask-form.tsx:49` | An answer or question made only of invisible characters (zero-width spaces, blank filler letters) can be sent and shows up as an empty slip. | Treat it as empty. |
| F4 | medium | `src/components/ask-form.tsx:67`, `src/components/reply-form.tsx` | Closing the tab while something is still waiting to be sent loses it without a word. | The browser asks before closing while a send is in progress. |
| F5 | low | `src/components/my-questions.tsx:22` | If the database code fails to download, the list fails with an unhandled error in the console. | Handle it. The page works without the list. |

### Security and data

| Id | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| S1 | high | `firestore.rules:44`, `firestore.rules:68` | The rate limit isn't tied firmly enough to the question or answer it is meant for. | Each write names the one question or answer it adds, and the rules check it. **Needs the rules to be published by hand.** |
| S2 | medium | `package.json` | Known vulnerabilities in development tools (`tar`, `minimatch`, `hono`). None of them ship to users. | Move to fixed versions. |
| S3 | low | `src/app/q/[id]/opengraph-image.tsx:8` | Adding anything after `?` in a preview image's address draws the image again instead of using the cached one. | See the status table. |

### Accessibility and interface

| Id | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| A1 | medium | `src/app/globals.css:45` | The outline that marks keyboard focus is pink. On the light slips (the question box and the buttons on answers) its contrast is 1.70, and 3 is needed. | Dark outline on slips. |
| A2 | medium | `src/components/share-panel.tsx:156` | Pressing "Delete question" with the keyboard loses focus, because the button is replaced. Escape doesn't cancel. | Move focus to "Cancel", return it afterwards, support Escape. |
| A3 | medium | `src/components/wall.tsx:72` | Deleting an answer loses keyboard focus. Escape doesn't cancel. | Move focus to the wall, support Escape. |
| A4 | medium | `src/components/ask-form.tsx:109` | The character counter is announced on every keystroke by screen readers. | Describe the box with it, and announce only near the limit. |
| A5 | medium | `src/components/question-wall.tsx:119` | New answers arrive silently for screen readers. | Announce the new count politely. |
| A6 | medium | `src/components/ask-form.tsx:107`, `src/components/reply-form.tsx:70`, `src/components/share-panel.tsx:163` | Low contrast: question placeholder 1.90, answer placeholder 3.65, note under the share panel 4.46 (4.5 needed), border of the answer box 1.84 (3 needed). | Raise all four. |
| A7 | low | `src/components/wall.tsx:146` | The button that deletes an answer is smaller than 24 px, and on touch screens it sits on top of the answer's first line. | 32 px button, and room for it. |

### Performance and algorithms

| Id | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| P1 | high | `src/lib/limits.ts:13` | Every visitor to a busy wall loads 300 answers. Each is a billed read, and the free plan has 50,000 a day, so about 166 visits use it up and the app stops for everyone. | Load 60, and more on request. Show the real total from a count. |
| P2 | medium | `src/components/wall.tsx:121` | Every slip renders again for each new answer, each clock tick and each change to the question. | Render a slip only when it changes. |
| P3 | medium | `src/lib/firebase.ts:11` | Every page downloads the database code, even when there is nothing to read. | Load it only when needed. |
| P4 | medium | `src/components/my-questions.tsx:62` | "Your questions" shows every question ever asked, and counts answers only once. | Show the newest ten with a "Show all" button. Count again when an answer arrives (this part starts working when the new rules are published). |
| P5 | medium | `src/components/question-wall.tsx:123`, `src/components/wall.tsx:98` | A question page jumps while its answers load: the answer box is taller than the space kept for it, and the footer is on screen first and then pushed away. Layout shift 0.44, where up to 0.1 is good. | Keep the right space. |

### SEO, errors and clean-up

| Id | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| E1 | low | `src/lib/site.ts:15` | The sitemap says the home page last changed in November. | Correct the date. |
| E2 | low | `src/app/error.tsx:5`, `src/app/global-error.tsx:4` | "Try again" only renders again. It doesn't fetch again, so it can't recover from a failed load. | Use `retry`, which the current Next.js documentation recommends. |
| E3 | low | `src/components/ask-form.tsx`, `src/components/reply-form.tsx` | The same code for slow sends and counters exists twice. | Share it. |

## Missing features

**Necessary**

- N1. A way to report a question that works without a GitHub account and doesn't post the question's link in public (`src/components/question-wall.tsx:171`). Needs a contact address from the owner.

**Recommended**

- R1. Firebase App Check, so only the real site can write. Needs a Firebase setting.
- R2. Notifications for new answers. Large.
- R3. Manage your questions from another device, with a private link. Medium.
- R4. A word filter that the asker can switch on. Medium.
- R5. Save a slip as an image, for stories. Small to medium.
- R6. Show answers sooner on slow phones by sending the first ones with the page. Medium.

## Status

| Id | Status | Notes |
|---|---|---|
| F1, F2, F3, F4 | fixed | End-to-end tests that failed before |
| F5 | fixed | The list is left out when its code can't be loaded. No test of its own |
| S1 | fixed, **waiting to be published** | Rules tests and integration tests. See "Publishing the rules" |
| S2 | fixed for high and low | From 29 to 5. The 5 left are moderate, deep inside `firebase-tools`, and have to be fixed there. Nothing that ships to users is affected |
| S3 | won't fix | Next.js adds its own `?` part to the image's address, so it can't be ignored. Each image is still cached. A flood would have to be blocked in Vercel's firewall |
| A1–A5, A7 | fixed | End-to-end tests that failed before |
| A6 | fixed | Now 5.06, 5.43, 6.07 and 3.43 |
| P1 | fixed | 60 answers at first. End-to-end test for older answers |
| P2, P3 | fixed | Measured below |
| P4, P5 | fixed | End-to-end tests that failed before |
| E1, E3 | fixed | |
| E2 | fixed | Follows the Next.js documentation. No test of its own |
| N1 | deferred | Needs a contact address from the owner |
| R1–R6 | proposals | See below |

## Publishing the rules

The app and the rules are published separately, and the order matters:

1. Merge, and let Vercel put the app live. It works with the rules that are live now and with the new ones.
2. Then run `pnpm deploy:rules`, soon after.

The other way around breaks sending for everyone until the app is live. A tab that was opened before step 1 can't send after step 2 until it is reloaded. A tab opened between the two steps may show one error and then works. To go back, put the old rules back only together with the old app.

Once both are live, remove `rulesWantNames` from `src/lib/whisper.ts`, `/meta/rules` from the rules, and `tests/integration/earlier.rules`.

## Before and after

Both versions as production builds in the same container, taking turns, against the emulators. Lighthouse runs as a phone, middle of 3. The machine was busy, so times vary a lot between runs. Sizes and counts don't.

| | Before | After |
|---|---|---|
| JavaScript the home page downloads | 380 KB | 208 KB |
| Answers read when a wall with 300 answers opens | 300 | 60 |
| Elements on that page | 1,980 | 544 |
| Time until its answers show (processor slowed 4 times, middle of 5) | 3.8 s | 2.7 s |
| Processor time in that visit (same runs) | 3.2 s | 1.9 s |
| Processor time for one new answer on that wall | 0.23 s | 0.14 s |
| Layout shift on that wall | 0.44 | 0 |
| Lighthouse performance: home, ideas, that wall | 93, 88, 29 | 100, 100, 58 |
| Lighthouse accessibility, best practices | 100, 96 | 100, 96 |
| Lighthouse SEO | 100 (91 on question pages, which are kept out of search on purpose) | the same |
| Tests | 33: 14 rules, 19 end-to-end | 126: 50 unit, 25 rules, 17 integration, 34 end-to-end |

## Proposals

| Id | What | Effort | Needs |
|---|---|---|---|
| R1 | App Check with reCAPTCHA Enterprise. Scripts that aren't the site can't write | half a day | A key and a setting in Firebase. Try it in "monitor" mode first |
| R5 | "Save as image" on a slip, for stories. The preview image code can draw it | 1 day | |
| R4 | A switch that hides answers with words from a list until the asker looks | 1–2 days | The list, in the languages your visitors use |
| R3 | A private link that lets another device manage a question | 2–3 days | A rules change. Whoever has the link can delete the question |
| R6 | Send the first answers with the page itself. Question pages still download 363 KB of JavaScript before the answers show | 2–3 days | Every visit then reads them twice, or live updates have to start from the server's copy |
| R2 | Push notifications for new answers | 1–2 weeks | A server part (Cloud Functions), which needs the paid Firebase plan |

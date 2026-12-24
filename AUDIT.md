# Audit, 2026-12-24

A critical pass over the whole app, starting from `main` at `f581a3c`. Locations refer to that commit.

Severity: **critical** (data loss or the app is unusable), **high** (many people hit it, or a protection doesn't hold), **medium** (some people hit it, or it costs money or time), **low** (small or rare).

## What the app is

Whisperbox is for people who want honest answers from friends, classmates or followers. You write a question, share its link, and read anonymous answers as they arrive. Nobody signs up: the browser gets an anonymous Firebase account, which is only used to let the asker manage their question and to limit how often one browser can post.

**Flows:** ask a question (typed, from an idea chip, or from `/ideas`), share the link (copy, WhatsApp, device share sheet), answer, read the wall live, close and reopen a question, delete an answer, delete a question, find your questions again on the home page, report a question, preview a link in a chat app, and the error states of each (offline, slow, wrong link, deleted, closed, rate limited).

**How to run it:** `pnpm dev`, or `pnpm build && pnpm start`. Tests: `pnpm test:rules` and `pnpm test:e2e` on the Firebase emulators (Java needed).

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
| A1 | high | `src/components/ask-form.tsx:107` | The question box shows nothing when it gets keyboard focus. | Visible focus ring on the slip. |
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
| P4 | medium | `src/components/my-questions.tsx:62` | "Your questions" shows every question ever asked, and counts answers only once. | Show the newest ten with a "Show all" button. Count again when an answer arrives. |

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

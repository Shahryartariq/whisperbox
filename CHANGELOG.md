# Changelog

## Unreleased

### Features
- "Your questions" on the home page shows how many answers each question has.
- "Show older answers" on walls with more than 60 answers. Before, only the newest 300 could be read or deleted. The wall shows how many answers there are in all.
- "Your questions" starts with the newest ten and has a "Show all" button. The number of answers keeps up while the page is open.

### Fixes
- Opening a link no longer creates an anonymous account. Only writing does, so a school or hostel network doesn't run out of new accounts because people read. If it does run out, the page says so instead of blaming the connection.
- An answer or question made only of invisible characters can't be sent.
- The browser asks before closing the page while something is still being sent.
- "Try again" on the error page loads the page's data again.
- On a weak connection, a question no longer says "This question was deleted" when the database just can't be reached. The page says so and fills in once the connection is back.
- A question typed while the home page is still loading is kept instead of being wiped or leaving the button stuck.
- The button that deletes an answer is visible on iPads and other touch screens.
- Long words no longer push the question page wider than a phone screen, and line breaks in a question are kept.
- Urdu, Arabic and Hebrew text runs right to left. Link previews for scripts the image renderer can't draw use a general card instead of broken letters.
- Deleting a question closes it first, so an answer sent at that moment isn't left behind in the database.
- After deleting a question, Back no longer leads to it.
- A closed question no longer invites people to be the first to answer, and its share panel says it's closed.
- A wrong address says the page doesn't exist, instead of talking about a question.
- The header fits on very narrow phones.

### Accessibility
- The outline that marks keyboard focus is easy to see on light paper too.
- Deleting a question or an answer keeps the keyboard focus in place, and Escape cancels.
- Screen readers announce new answers, and no longer read the character count on every keystroke.
- Placeholders, small notes and the border of the answer box have more contrast.
- The button that deletes an answer is bigger and no longer covers the text.

### Security
- Each question and answer is tied to its own rate-limit record. The new rules in `firestore.rules` have to be published after the app is live.

### Privacy
- The preview image of a question is cached for an hour instead of a week, so it goes soon after the question is deleted.
- The privacy page says more exactly what the rate-limit record holds and how long previews last.

### Performance
- A wall loads 60 answers at first instead of 300, which saves up to 240 database reads per visit.
- The home page no longer downloads the database code for people who haven't asked anything.
- A new answer no longer renders the whole wall again.
- A question page no longer jumps while its answers load.
- The site's own preview image is cached instead of being redrawn on every request.

## 1.0.0 (2026-11-13)

First public release.

### Features
- Ask a question and get a share link (copy, WhatsApp or the device share sheet).
- Anonymous answers that appear on the wall in real time.
- The asker can close a question, delete answers or delete the whole question.
- "Your questions" list for the browser that asked them.
- `/ideas`: 44 question ideas in five groups, each one tap from a new link.
- Link-preview image for every question.

### Security
- Firestore rules: answers store no author, only the asker can manage a question, nothing can be edited after posting, and length and rate limits apply (1 question per 30 s, 1 answer per 10 s per browser).
- Content Security Policy, HSTS and other security headers.
- Lean Firebase Auth setup (no popup helper script or iframe).
- Patched a vulnerable transitive dependency (`@grpc/grpc-js`), with a dependency audit in CI, Dependabot, `SECURITY.md` and `security.txt`.

### SEO
- Canonical URLs, Open Graph and X cards, sitemap, robots.txt, web app manifest and icons.
- JSON-LD: WebSite, WebApplication, FAQPage, BreadcrumbList.
- Question pages are `noindex` (personal content) but keep their link previews.

### Pages
- Home with how-it-works and FAQ, `/privacy`, `/terms`, error and not-found pages.

### Reliability
- Error messages say what actually happened (too fast, no connection, service busy) instead of always blaming the rate limit.
- A countdown shows when you can send the next answer or create the next question.
- Offline, sending explains the wait and completes when the connection returns.
- Answers load even when the anonymous sign-in is slow or blocked, and sign-in retries when you're back online.
- A failed database lookup on the server no longer shows "no question at this link" for a real question.
- One anonymous sign-in per page, so a browser's identity can't change mid-visit.
- Deleting an answer takes two taps, and failed deletes or copies are reported.
- The asker no longer sees the answer box flash on their own question.
- "Report it" link on every question, and a note when a wall passes 300 answers.

### Performance
- Fonts are self-hosted through `next/font` with the headline font preloaded.
- Firebase loads on demand after the page has rendered.
- Server functions run in Mumbai, next to the database.
- Question preview images are cached at the CDN instead of being redrawn for every visitor.

### Fixes
- The home form no longer stays stuck on "Creating your link…" after you delete a question and come back.
- Inner pages (`/ideas`, `/privacy`, `/terms`) now carry their own social title, URL and preview image.

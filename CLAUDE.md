@AGENTS.md

# Whisperbox

Ask a question, share the link, and read anonymous answers as they arrive. Nobody signs up. Live: https://getwhisperbox.vercel.app

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Firebase (Firestore, Anonymous Auth), Vitest, Playwright.

Package manager: pnpm. Do not use npm or yarn, and do not commit a `package-lock.json`. Node.js: >=22 (see `package.json`).

## Commands

- `pnpm dev`: start the dev server
- `pnpm build`: production build
- `pnpm lint`: lint
- `pnpm typecheck`: type-check
- `pnpm test:unit`: unit tests, no emulator needed
- `pnpm test:rules`: Firestore rules tests and integration tests of `src/lib/whisper.ts`
- `pnpm test:e2e`: browser tests (Playwright)
- `pnpm emulators`: start the Firebase emulators

Other scripts are in `package.json`.

## Rules

- Never commit to `main`. Work on a branch and open a pull request.
- Before opening a pull request, run `pnpm lint` and `pnpm typecheck`. CI runs on every pull request.
- Write commit messages and pull request titles as one plain sentence that says what changed.
- Never commit secrets or `.env` files. A new environment variable also goes in `.env.example`, with no real value.
- Security comes from `firestore.rules`, not from app code. Any change to what data can be read or written needs a rules change and a test in `tests/rules` (`pnpm test:rules`).
- Add user-visible changes to `CHANGELOG.md`.
- Tests run on the Firebase emulators, never against the live project. `pnpm deploy:rules` changes production: do not run it unless asked. The app has to work with the published rules and the new ones, because they go live separately: see "Publishing the rules" in `AUDIT.md`.
- When behaviour or setup changes, update `README.md` in the same pull request.

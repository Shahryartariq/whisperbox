"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { markSent, useCooldown } from "@/lib/cooldown";
import { describeWriteError, wasRefused } from "@/lib/errors";
import { HOME_IDEAS } from "@/lib/ideas";
import { QUESTION_COOLDOWN_SECONDS, QUESTION_MAX, QUESTION_MIN } from "@/lib/limits";
import { sendable } from "@/lib/text";
import { prepareToSend, signInToSend } from "@/lib/use-anon-user";
import { useSending } from "@/lib/use-sending";
import { CharCount } from "./char-count";

/**
 * Reads ?q= (set by "Ask this" on /ideas) and hands it to the form. It's a
 * separate component because useSearchParams needs a Suspense boundary: if the
 * form itself sat inside one, it would be swapped out while the page loads and
 * anything typed by then would be lost.
 */
function IdeaFromUrl({ onIdea }: { onIdea: (idea: string) => void }) {
  const idea = (useSearchParams().get("q") ?? "").slice(0, QUESTION_MAX);
  // Effects run again when Next.js shows a page it kept alive. Apply each idea
  // once, so coming back doesn't overwrite edits.
  const applied = useRef("");
  useEffect(() => {
    if (!idea || applied.current === idea) return;
    applied.current = idea;
    onIdea(idea);
  }, [idea, onIdea]);
  return null;
}

export function AskForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const slow = useSending(busy);
  const [error, setError] = useState<string | null>(null);
  // One second more than the server's limit, to allow for clock differences.
  const wait = useCooldown("question", QUESTION_COOLDOWN_SECONDS + 1);

  // On a slow connection people start typing before this component is running.
  // Their text stays on screen but isn't in the state yet, so pick it up.
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const typed = box.current?.value;
    if (typed) setText(typed);
  }, []);

  const trimmed = sendable(text);
  const tooShort = text.length > 0 && trimmed.length < QUESTION_MIN;
  const canSubmit =
    trimmed.length >= QUESTION_MIN && trimmed.length <= QUESTION_MAX && !busy && wait === 0;

  const writing = trimmed.length > 0;
  useEffect(() => {
    if (writing) prepareToSend();
  }, [writing]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const [user, { createQuestion }] = await Promise.all([signInToSend(), import("@/lib/whisper")]);
      const id = await createQuestion(user.uid, trimmed);
      markSent("question");
      // Next.js keeps this page's state when you come back to it, so reset the
      // form now; otherwise the button stays stuck on "Creating your link…".
      setText("");
      setBusy(false);
      router.push(`/q/${id}?new=1`);
    } catch (err) {
      if (wasRefused(err)) markSent("question");
      setError(describeWriteError(err, "question"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Suspense fallback={null}>
        <IdeaFromUrl onIdea={setText} />
      </Suspense>
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <div className="slip rounded-sm bg-paper px-6 pb-4 pt-6 text-ink shadow-[0_18px_40px_-18px_rgb(0_0_0/0.7)] outline-offset-4 outline-blush [--tilt:-0.6deg] has-[:focus-visible]:outline-3">
        <textarea
          id="question"
          ref={box}
          dir="auto"
          value={text}
          readOnly={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
          maxLength={QUESTION_MAX}
          rows={3}
          placeholder="Who loves me?"
          aria-describedby="question-count"
          className="w-full resize-none bg-transparent text-3xl font-bold leading-tight tracking-tight text-ink placeholder:font-medium placeholder:text-ink/65 focus:outline-none sm:text-4xl"
        />
        <CharCount
          id="question-count"
          length={trimmed.length}
          max={QUESTION_MAX}
          hint={tooShort ? `Write at least ${QUESTION_MIN} characters.` : undefined}
          className="mt-2 block text-right text-sm text-ink/70"
        />
      </div>

      <div role="group" className="flex flex-wrap gap-2" aria-label="Question ideas">
        {HOME_IDEAS.map((idea) => (
          <button
            key={idea}
            type="button"
            onClick={() => setText(idea)}
            disabled={busy}
            className="rounded-full border border-haze/40 px-3.5 py-1.5 text-sm text-haze transition-colors hover:border-blush hover:text-paper"
          >
            {idea}
          </button>
        ))}
        <Link
          href="/ideas"
          className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-paper underline underline-offset-4 hover:text-blush"
        >
          More question ideas
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={!canSubmit}
          className="rounded-full bg-blush px-7 py-3.5 text-lg font-bold text-ink transition-colors hover:bg-blush-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Creating your link…" : wait > 0 ? `Create another in ${wait}s` : "Create my link"}
        </button>
      </div>

      {slow && (
        <p className="text-sm text-haze" aria-live="polite">
          Waiting for your internet connection. Your link will be ready as soon as you&apos;re back online.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-blush">
          {error}
        </p>
      )}
    </form>
  );
}

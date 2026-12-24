"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { markSent, useCooldown } from "@/lib/cooldown";
import { describeWriteError, wasRefused } from "@/lib/errors";
import { REPLY_COOLDOWN_SECONDS, REPLY_MAX } from "@/lib/limits";
import { sendable } from "@/lib/text";
import { prepareToSend, signIn } from "@/lib/use-anon-user";
import { useSending } from "@/lib/use-sending";
import { whenOnline } from "@/lib/when-online";
import { CharCount } from "./char-count";

export function ReplyForm({ questionId }: { questionId: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const slow = useSending(busy);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One second more than the server's limit, to allow for clock differences.
  const wait = useCooldown("reply", REPLY_COOLDOWN_SECONDS + 1);

  const trimmed = sendable(text);
  const canSend = trimmed.length > 0 && trimmed.length <= REPLY_MAX && !busy && wait === 0;

  const writing = trimmed.length > 0;
  useEffect(() => {
    if (writing) prepareToSend();
  }, [writing]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      const [user, { addReply }] = await Promise.all([whenOnline(signIn), import("@/lib/whisper")]);
      await addReply(user.uid, questionId, trimmed);
      markSent("reply");
      setText("");
      setSent(true);
    } catch (err) {
      if (wasRefused(err)) markSent("reply");
      setError(describeWriteError(err, "reply"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <label htmlFor="answer" className="sr-only">
        Your answer
      </label>
      <textarea
        id="answer"
        dir="auto"
        value={text}
        readOnly={busy}
        onChange={(e) => {
          setText(e.target.value);
          setSent(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
        maxLength={REPLY_MAX}
        rows={3}
        placeholder="Write your answer. Nobody will know it's you."
        aria-describedby="answer-count"
        className="w-full resize-none rounded-md border border-haze/60 bg-dusk-deep/70 px-4 py-3 text-lg text-paper placeholder:text-haze/80 focus:border-blush"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="submit"
          disabled={!canSend}
          className="rounded-full bg-blush px-6 py-3 font-bold text-ink transition-colors hover:bg-blush-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Sending…" : wait > 0 ? `Send another in ${wait}s` : "Send anonymously"}
        </button>
        <CharCount
          id="answer-count"
          length={trimmed.length}
          max={REPLY_MAX}
          className="text-sm text-haze"
        />
      </div>
      <div aria-live="polite" className="min-h-5">
        {slow && (
          <p className="text-sm text-haze">
            Waiting for your internet connection. Your answer will send as soon as you&apos;re back online.
          </p>
        )}
        {sent && !busy && (
          <p className="text-sm text-paper">
            Sent. Your answer is on the wall with no name on it.{" "}
            <Link href="/" className="font-semibold text-blush underline underline-offset-4">
              Ask your own question
            </Link>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-blush">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

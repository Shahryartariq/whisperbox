"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { describeReadError } from "@/lib/errors";
import { answersLabel } from "@/lib/labels";
import { REPLY_PAGE } from "@/lib/limits";
import { REPO_URL } from "@/lib/site";
import { useAnonUser } from "@/lib/use-anon-user";
import type { Question, Reply } from "@/lib/whisper";
import { NoQuestion } from "./no-question";
import { ReplyForm } from "./reply-form";
import { SharePanel } from "./share-panel";
import { Wall } from "./wall";

export function QuestionWall({ id, initialText }: { id: string; initialText: string }) {
  const { user, ready } = useAnonUser();
  // Read ?new=1 once, then drop it from the address bar so a copied URL is clean.
  const params = useSearchParams();
  const [isNew] = useState(() => params.get("new") === "1");
  useEffect(() => {
    if (isNew) window.history.replaceState(null, "", `/q/${id}`);
  }, [isNew, id]);

  // undefined = still loading, null = deleted
  const [question, setQuestion] = useState<Question | null | undefined>(undefined);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [repliesLoaded, setRepliesLoaded] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  // How many answers there are in all, when that's more than were loaded.
  const [total, setTotal] = useState<number | null>(null);
  // How many answers to load, and whether a bigger batch is on its way.
  const [max, setMax] = useState(REPLY_PAGE);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  // Reading is public, so this doesn't wait for the anonymous sign-in:
  // answers still load when sign-in is slow or blocked.
  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    import("@/lib/whisper")
      .then((w) => {
        if (cancelled) return;
        stop = w.watchQuestion(
          id,
          setQuestion,
          (e) => setError(describeReadError(e, "question")),
          () => setUnreachable(true),
        );
      })
      .catch(() => !cancelled && setError(describeReadError(null, "question")));
    return () => {
      cancelled = true;
      stop();
    };
  }, [id]);

  // Separate from the question, because "Show older answers" restarts only this one.
  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    import("@/lib/whisper")
      .then((w) => {
        if (cancelled) return;
        stop = w.watchReplies(
          id,
          max,
          (r, older) => {
            setReplies(r);
            setHasOlder(older);
            setRepliesLoaded(true);
            setLoadingOlder(false);
          },
          (e) => {
            setError(describeReadError(e, "answers"));
            setLoadingOlder(false);
          },
        );
      })
      .catch(() => !cancelled && setError(describeReadError(null, "answers")));
    return () => {
      cancelled = true;
      stop();
    };
  }, [id, max]);

  // Counting costs one read per thousand answers. It waits a moment, so a burst
  // of answers is counted once.
  useEffect(() => {
    if (!hasOlder) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const { countReplies } = await import("@/lib/whisper");
        const n = await countReplies(id);
        if (!cancelled) setTotal(n);
      } catch {
        // "60+ answers" is still right.
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [id, hasOlder, replies]);

  // The server couldn't look the question up, and it turns out there isn't one.
  if (question === null && !initialText) return <NoQuestion />;

  if (question === null) {
    return (
      <div className="py-10">
        <h1 className="text-3xl font-extrabold">This question was deleted.</h1>
        <p className="mt-3 text-haze">The person who asked it removed it along with its answers.</p>
        <Link href="/" className="mt-6 inline-block font-bold text-blush underline underline-offset-4">
          Ask your own question
        </Link>
      </div>
    );
  }

  const isOwner = !!user && !!question && question.ownerUid === user.uid;
  const open = question?.open ?? true;
  const count = replies.length;
  const countLabel =
    hasOlder && total !== null && total > count ? answersLabel(total) : answersLabel(count, hasOlder);
  // Until we know both the question and who this browser is, we can't tell the
  // asker from a visitor, so show neither the share panel nor the answer box.
  const deciding = !question || !ready;

  return (
    <article>
      <h1
        dir="auto"
        className="whitespace-pre-line text-4xl font-extrabold leading-[1.02] tracking-tight wrap-anywhere [font-variation-settings:'wdth'_78] sm:text-6xl"
      >
        {question?.text ?? (initialText || "Loading question…")}
      </h1>
      <p role="status" className="mt-3 text-haze">
        {repliesLoaded ? countLabel : " "}
        {repliesLoaded && question && !open && ". Closed to new answers."}
      </p>

      {/* As tall as the answer box, so nothing below moves when it appears. */}
      <div className={deciding && !unreachable ? "mt-8 min-h-[209px]" : "mt-8"}>
        {deciding ? null : isOwner && question ? (
          <SharePanel question={question} isNew={isNew} />
        ) : !open ? (
          <p className="rounded-lg border border-haze/30 px-5 py-4 text-haze">
            This question isn&apos;t taking answers anymore.{" "}
            <Link href="/" className="font-semibold text-blush underline underline-offset-4">
              Ask your own
            </Link>
          </p>
        ) : (
          <ReplyForm questionId={id} />
        )}
      </div>

      {unreachable && question === undefined && !error && (
        <p role="status" className="mt-4 text-sm text-blush">
          Can&apos;t reach Whisperbox right now. Check your internet connection. The answers will
          appear here as soon as you&apos;re back online.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-blush">
          {error}
        </p>
      )}

      <section aria-label="Answers" className="mt-12">
        <Wall questionId={id} replies={replies} loaded={repliesLoaded} isOwner={isOwner} open={open} />
        {hasOlder && (
          <button
            type="button"
            onClick={() => {
              setLoadingOlder(true);
              // Every step loads the wall again from the top, so take growing steps.
              setMax(max * 3);
            }}
            disabled={loadingOlder}
            className="mt-2 rounded-full border border-haze/40 px-5 py-2.5 font-semibold text-paper hover:border-blush disabled:opacity-50"
          >
            {loadingOlder ? "Loading older answers…" : "Show older answers"}
          </button>
        )}
      </section>

      {question && !deciding && !isOwner && (
        <p className="mt-16 text-sm text-haze">
          Something wrong with this question?{" "}
          <a
            href={`${REPO_URL}/issues/new?title=${encodeURIComponent(`Report: question ${id}`)}&body=${encodeURIComponent("What's wrong with this question or its answers?\n\n")}`}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4 hover:text-paper"
          >
            Report it
          </a>
        </p>
      )}
    </article>
  );
}

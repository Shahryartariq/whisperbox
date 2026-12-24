"use client";

import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { describeWriteError } from "@/lib/errors";
import type { Reply } from "@/lib/whisper";

const PAPERS = ["bg-paper", "bg-paper-pink", "bg-paper-mint"];

/** Stable pseudo-random number per reply, so a slip keeps its tilt and colour. */
function hash(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

// A shared clock that ticks every 30s (client only), for "5 minutes ago" labels.
let clock = 0;
function subscribeClock(onChange: () => void) {
  // Nothing ticked while no wall was on screen, so the last reading may be old.
  clock = Date.now();
  const t = setInterval(() => {
    clock = Date.now();
    onChange();
  }, 30_000);
  return () => clearInterval(t);
}
function readClock() {
  if (!clock) clock = Date.now();
  return clock;
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function timeAgo(date: Date | null, now: number) {
  if (!now) return "";
  if (!date) return "just now";
  const s = Math.round((date.getTime() - now) / 1000);
  if (s > -45) return "just now";
  if (s > -3600) return rtf.format(Math.round(s / 60), "minute");
  if (s > -86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

export function Wall({
  questionId,
  replies,
  loaded,
  isOwner,
  open,
}: {
  questionId: string;
  replies: Reply[];
  loaded: boolean;
  isOwner: boolean;
  open: boolean;
}) {
  // Replies present in the first snapshot don't animate; later ones drop in.
  const seen = useRef<Set<string> | null>(null);
  const oldest = useRef<number | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const now = useSyncExternalStore(subscribeClock, readClock, () => 0);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const remove = useCallback(
    async (replyId: string) => {
      setDeleteError(null);
      // The slip is about to go, and the keyboard focus would go with it.
      box.current?.focus({ preventScroll: true });
      try {
        const { deleteReply } = await import("@/lib/whisper");
        await deleteReply(questionId, replyId);
      } catch (err) {
        setDeleteError(describeWriteError(err, "manage"));
      }
    },
    [questionId],
  );

  useEffect(() => {
    if (!loaded) return;
    // Older answers can turn up later too ("Show older answers"). Those don't drop in.
    const before = oldest.current ?? 0;
    oldest.current = replies.at(-1)?.createdAt?.getTime() ?? oldest.current;
    if (seen.current === null) {
      seen.current = new Set(replies.map((r) => r.id));
      return;
    }
    const unseen = replies.filter((r) => !seen.current!.has(r.id));
    unseen.forEach((r) => seen.current!.add(r.id));
    const arrived = unseen.filter((r) => !r.createdAt || r.createdAt.getTime() >= before).map((r) => r.id);
    if (arrived.length === 0) return;
    setFresh((prev) => new Set([...prev, ...arrived]));
  }, [replies, loaded]);

  if (!loaded) {
    // A screen tall, so the answers don't push the footer away when they appear.
    return <p className="min-h-screen text-haze">Loading answers…</p>;
  }

  return (
    <div ref={box} tabIndex={-1} className="outline-none!">
      {deleteError && (
        <p role="alert" className="mb-4 text-sm text-blush">
          The answer wasn&apos;t deleted. {deleteError}
        </p>
      )}
      {replies.length === 0 ? (
        <p className="rounded-lg border border-dashed border-haze/30 px-5 py-10 text-center text-haze">
          {!open
            ? "This question closed without any answers."
            : isOwner
              ? "No answers yet. Share your link and they'll appear here as they come in."
              : "No answers yet. Yours can be the first."}
        </p>
      ) : (
        <ul className="columns-1 gap-5 sm:columns-2">
          {replies.map((r) => (
            <Slip
              key={r.id}
              id={r.id}
              text={r.text}
              sentAt={r.createdAt?.toISOString()}
              ago={timeAgo(r.createdAt, now)}
              isNew={fresh.has(r.id)}
              onDelete={isOwner ? remove : undefined}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * One answer. Takes plain values, so memo can tell when nothing changed: a new
 * answer or a tick of the clock then renders only the slips it affects.
 */
const Slip = memo(function Slip({
  id,
  text,
  sentAt,
  ago,
  isNew,
  onDelete,
}: {
  id: string;
  text: string;
  sentAt: string | undefined;
  ago: string;
  isNew: boolean;
  onDelete: ((id: string) => void) | undefined;
}) {
  // Deleting takes two taps, so a slip of the thumb doesn't remove an answer.
  const [confirming, setConfirming] = useState(false);
  const h = hash(id);
  const tilt = ((h % 7) - 3) * 0.45;
  return (
    <li
      style={{ "--tilt": `${tilt}deg` } as React.CSSProperties}
      className={`slip ${isNew ? "slip-new" : ""} ${PAPERS[h % PAPERS.length]} group relative mb-5 break-inside-avoid rounded-sm pb-3 pl-5 pt-4 ${onDelete ? "pr-10" : "pr-5"} text-ink shadow-[0_14px_30px_-16px_rgb(0_0_0/0.75)]`}
    >
      <p dir="auto" className="whitespace-pre-wrap break-words font-hand text-[1.65rem] font-medium leading-[1.15]">
        {text}
      </p>
      <p className="mt-2 text-xs text-ink/70">
        <time dateTime={sentAt}>{ago}</time>
      </p>
      {onDelete && (
        <button
          type="button"
          onClick={() => {
            setConfirming(!confirming);
            if (confirming) onDelete(id);
          }}
          onBlur={() => setConfirming(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setConfirming(false);
          }}
          aria-label={confirming ? "Confirm: delete this answer" : "Delete this answer"}
          className={
            confirming
              ? "absolute right-1.5 top-1.5 h-8 rounded bg-ink px-2.5 text-xs font-bold text-paper"
              : "absolute right-1.5 top-1.5 size-8 rounded text-lg leading-none text-ink/70 hover:text-ink focus-visible:text-ink can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:focus-visible:opacity-100"
          }
        >
          {confirming ? "Delete?" : "×"}
        </button>
      )}
    </li>
  );
});

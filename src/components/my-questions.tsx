"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { answersLabel } from "@/lib/labels";
import { useAnonUser } from "@/lib/use-anon-user";
import type { Question } from "@/lib/whisper";

/** Shown before "Show all". */
const FIRST = 10;
/** Each count costs a database read, so only the newest questions get one. */
const COUNTED = 30;

/** The questions this browser created. Hidden until there is at least one. */
export function MyQuestions() {
  const { user } = useAnonUser();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let stop = () => {};
    import("@/lib/whisper")
      .then((w) => {
        if (!cancelled) stop = w.watchMyQuestions(user.uid, setQuestions, () => setQuestions([]));
      })
      .catch(() => {}); // Offline: the page works without the list.
    return () => {
      cancelled = true;
      stop();
    };
  }, [user]);

  if (questions.length === 0) return null;

  return (
    <section aria-labelledby="mine" className="mt-20">
      <h2 id="mine" className="text-lg font-bold text-paper">
        Your questions
      </h2>
      <p className="mt-1 text-sm text-haze">Saved in this browser. Open one to read its answers.</p>
      <ul className="mt-5 divide-y divide-haze/15 border-y border-haze/15">
        {(showAll ? questions : questions.slice(0, FIRST)).map((q, i) => (
          <MyQuestion key={q.id} question={q} counted={i < COUNTED} />
        ))}
      </ul>
      {questions.length > FIRST && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
          className="mt-4 font-semibold text-paper underline underline-offset-4 hover:text-blush"
        >
          {showAll ? `Show the newest ${FIRST}` : `Show all ${questions.length}`}
        </button>
      )}
    </section>
  );
}

function MyQuestion({ question: q, counted }: { question: Question; counted: boolean }) {
  const [count, setCount] = useState<number | null>(null);

  // How many answers it has, so you can see which question has something to read.
  // lastReplyId changes with every answer, so the number keeps up.
  useEffect(() => {
    if (!counted) return;
    let cancelled = false;
    import("@/lib/whisper")
      .then((w) => w.countReplies(q.id))
      .then((n) => !cancelled && setCount(n))
      .catch(() => {}); // Offline or busy: the list still works without the number.
    return () => {
      cancelled = true;
    };
  }, [q.id, q.lastReplyId, counted]);

  return (
    <li>
      <Link href={`/q/${q.id}`} className="flex items-baseline justify-between gap-4 py-3.5 hover:text-blush">
        <span dir="auto" className="truncate text-lg font-semibold">
          {q.text}
        </span>
        <span className="shrink-0 text-sm text-haze">
          {count !== null && `${answersLabel(count)} · `}
          {q.open ? "Open" : "Closed"}
        </span>
      </Link>
    </li>
  );
}

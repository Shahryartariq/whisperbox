"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { answersLabel } from "@/lib/labels";
import { useAnonUser } from "@/lib/use-anon-user";
import type { Question } from "@/lib/whisper";

/** Each count costs database reads, so only the newest questions get one. */
const COUNTED = 30;

/** The questions this browser created. Hidden until there is at least one. */
export function MyQuestions() {
  const { user } = useAnonUser();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let stop = () => {};
    import("@/lib/whisper").then((w) => {
      if (!cancelled) stop = w.watchMyQuestions(user.uid, setQuestions, () => setQuestions([]));
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [user]);

  // Answer counts, so you can see which question has something to read. The key
  // changes only when the list does, not when a question opens or closes.
  const ids = questions
    .slice(0, COUNTED)
    .map((q) => q.id)
    .join(",");
  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    import("@/lib/whisper").then((w) => {
      for (const id of ids.split(",")) {
        w.countReplies(id).then(
          (n) => !cancelled && setCounts((prev) => ({ ...prev, [id]: n })),
          () => {}, // Offline or busy: the list still works without the number.
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  if (questions.length === 0) return null;

  return (
    <section aria-labelledby="mine" className="mt-20">
      <h2 id="mine" className="text-lg font-bold text-paper">
        Your questions
      </h2>
      <p className="mt-1 text-sm text-haze">Saved in this browser. Open one to read its answers.</p>
      <ul className="mt-5 divide-y divide-haze/15 border-y border-haze/15">
        {questions.map((q) => (
          <li key={q.id}>
            <Link
              href={`/q/${q.id}`}
              className="flex items-baseline justify-between gap-4 py-3.5 hover:text-blush"
            >
              <span dir="auto" className="truncate text-lg font-semibold">
                {q.text}
              </span>
              <span className="shrink-0 text-sm text-haze">
                {counts[q.id] !== undefined && `${answersLabel(counts[q.id])} · `}
                {q.open ? "Open" : "Closed"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

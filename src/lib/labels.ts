/** "1 answer", "12 answers", or "60+ answers" when there are more than were loaded. */
export const answersLabel = (count: number, more = false) =>
  `${count}${more ? "+" : ""} ${count === 1 && !more ? "answer" : "answers"}`;

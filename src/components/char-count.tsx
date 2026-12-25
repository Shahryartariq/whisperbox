/** From this many characters before the limit, screen readers are told once. */
const NEAR_LIMIT = 20;

/**
 * "12/200" under a text box. Point the box's aria-describedby at `id`: the count
 * is then read with the box, instead of being announced on every keystroke.
 */
export function CharCount({
  id,
  length,
  max,
  hint,
  className,
}: {
  id: string;
  length: number;
  max: number;
  hint?: string;
  className: string;
}) {
  return (
    <>
      <span id={id} className={className}>
        {hint && `${hint} `}
        {length}/{max}
        <span className="sr-only"> characters</span>
      </span>
      <span role="status" className="sr-only">
        {length >= max
          ? `You've reached the limit of ${max} characters.`
          : length >= max - NEAR_LIMIT && `Close to the limit of ${max} characters.`}
      </span>
    </>
  );
}

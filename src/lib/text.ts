/** Trims and stops walls of blank lines (three or more line breaks become two). */
export const tidy = (text: string) => text.trim().replace(/\n{3,}/g, "\n\n");

// Characters that take up a place but draw nothing: spaces of every kind, control
// and formatting characters (zero-width space, joiners, direction marks), and the
// "filler" letters people use to post an empty message.
const INVISIBLE = /[\p{White_Space}\p{Cc}\p{Cf}\p{Mn}\u115F\u1160\u2800\u3164\uFFA0]/gu;

/** The text as it would be sent, or "" when there is nothing in it to see. */
export const sendable = (text: string) => (text.replace(INVISIBLE, "") ? text.trim() : "");

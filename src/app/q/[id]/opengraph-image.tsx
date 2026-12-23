import { canDraw, OG_SIZE, renderOgCard } from "@/lib/og";
import { getPublicQuestion } from "@/lib/server-question";

export const alt = "A question on Whisperbox";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getPublicQuestion(id);
  // Cached for an hour, not longer: the image shows the question, so it has to go
  // soon after the asker deletes it. The fallback card is cached only briefly in
  // case the lookup failed.
  const found = q.state === "found";
  return renderOgCard(
    !found
      ? "Ask anything. Read what people really think."
      : canDraw(q.text)
        ? q.text
        : "Someone has a question for you.", // The link's title still shows the question itself.
    "Answer anonymously. No names, no sign-up.",
    found ? 3600 : 60,
  );
}

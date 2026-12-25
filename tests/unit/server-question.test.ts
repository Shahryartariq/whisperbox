import { afterEach, describe, expect, it, vi } from "vitest";
import { getPublicQuestion } from "../../src/lib/server-question";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());

function answerWith(response: Response | Error) {
  const fetch = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const found = (fields: object) => Response.json({ fields });

describe("getPublicQuestion", () => {
  it("returns the question", async () => {
    answerWith(found({ text: { stringValue: "Hi?" }, open: { booleanValue: false } }));
    expect(await getPublicQuestion("aaaa2222")).toEqual({ state: "found", text: "Hi?", open: false });
  });

  it.each(["", "short", "ABCD2345", "aaaa222l", "../../users", "aaaa2222/replies", "a".repeat(5000)])(
    "doesn't ask the database about an impossible id (%#)",
    async (id) => {
      const fetch = answerWith(found({}));
      expect(await getPublicQuestion(id)).toEqual({ state: "missing" });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("says missing only when the database says so", async () => {
    answerWith(new Response("", { status: 404 }));
    expect(await getPublicQuestion("aaaa3333")).toEqual({ state: "missing" });
  });

  it.each([
    ["the free quota is used up", new Response("", { status: 429 })],
    ["the database fails", new Response("", { status: 503 })],
    ["the network fails", new TypeError("fetch failed")],
    ["it takes too long", new DOMException("timed out", "TimeoutError")],
    ["the reply isn't JSON", new Response("<html>")],
    ["the question has no text", found({})],
  ])("doesn't claim the question is gone when %s", async (_, response) => {
    answerWith(response);
    expect(await getPublicQuestion("aaaa4444")).toEqual({ state: "unknown" });
  });
});

import { describe, expect, it } from "vitest";
import { sendable, tidy } from "../../src/lib/text";

describe("sendable", () => {
  it("trims, and keeps everything people can see", () => {
    expect(sendable("  hello there \n")).toBe("hello there");
    expect(sendable("👍🏽")).toBe("👍🏽");
    expect(sendable("آپ کیسے ہیں؟")).toBe("آپ کیسے ہیں؟");
    // A joiner inside visible text belongs there: here it holds one emoji together.
    expect(sendable("👩‍💻")).toBe("👩‍💻");
  });

  it.each([
    ["nothing", ""],
    ["spaces and line breaks", " \n\t\u00a0\u3000 "],
    ["zero-width characters", "\u200b\u200c\u200d\u2060\ufeff"],
    ["direction marks", "\u200e\u200f\u202e"],
    ["blank filler letters", "\u3164\u115f\u1160\uffa0\u2800"],
    ["accents with no letter", "\u0301\u0301"],
  ])("treats %s as empty", (_, text) => {
    expect(sendable(text)).toBe("");
  });
});

describe("tidy", () => {
  it("shortens walls of blank lines and leaves single ones alone", () => {
    expect(tidy("a\n\n\n\n\nb")).toBe("a\n\nb");
    expect(tidy("a\nb\n\nc")).toBe("a\nb\n\nc");
  });

  it("copes with a very long run of line breaks", () => {
    expect(tidy(`a${"\n".repeat(100_000)}b`)).toBe("a\n\nb");
  });
});

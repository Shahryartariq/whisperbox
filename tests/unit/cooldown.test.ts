import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { markSent, secondsLeft } from "../../src/lib/cooldown";

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("counts down to zero, separately for questions and answers", () => {
  expect(secondsLeft("reply", 11)).toBe(0);
  markSent("reply");
  expect(secondsLeft("reply", 11)).toBe(11);
  expect(secondsLeft("question", 31)).toBe(0);
  vi.advanceTimersByTime(10_500);
  expect(secondsLeft("reply", 11)).toBe(1);
  vi.advanceTimersByTime(500);
  expect(secondsLeft("reply", 11)).toBe(0);
});

it("never locks somebody out because the clock or the stored value is wrong", () => {
  store.set("wb:last-reply", String(Date.now() + 3_600_000)); // The clock was an hour ahead.
  expect(secondsLeft("reply", 11)).toBe(0);
  store.set("wb:last-reply", "not a number");
  expect(secondsLeft("reply", 11)).toBe(0);
});

it("works when the browser blocks storage", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  expect(() => markSent("reply")).not.toThrow();
  expect(secondsLeft("reply", 11)).toBe(0);
});

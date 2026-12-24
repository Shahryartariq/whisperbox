import { describe, expect, it } from "vitest";
import { describeReadError, describeWriteError, wasRefused } from "../../src/lib/errors";

const error = (code: string) => Object.assign(new Error("raw technical message"), { code });

describe("describeWriteError", () => {
  it("explains a refused write by what the person was doing", () => {
    expect(describeWriteError(error("permission-denied"), "reply")).toMatch(/10 seconds/);
    expect(describeWriteError(error("permission-denied"), "question")).toMatch(/30 seconds/);
    expect(describeWriteError(error("permission-denied"), "manage")).toMatch(/browser that asked/);
  });

  it("doesn't blame the connection when a network has used up its new accounts", () => {
    const message = describeWriteError(error("auth/too-many-requests"), "reply");
    expect(message).toMatch(/your network/);
    expect(message).not.toMatch(/check your internet/i);
  });

  it.each(["unavailable", "deadline-exceeded", "cancelled", "auth/network-request-failed"])(
    "calls %s a connection problem",
    (code) => expect(describeWriteError(error(code), "reply")).toMatch(/No connection/),
  );

  it.each([null, undefined, "text", 42, new Error("no code"), error("something-new")])(
    "has a plain message for anything else (%s)",
    (e) => {
      const message = describeWriteError(e, "question");
      expect(message).toMatch(/^That didn't work/);
      expect(message).not.toMatch(/technical/);
    },
  );
});

describe("describeReadError", () => {
  it("says which part didn't load", () => {
    expect(describeReadError(null, "question")).toMatch(/this question/);
    expect(describeReadError(error("internal"), "answers")).toMatch(/the answers/);
    expect(describeReadError(error("resource-exhausted"), "answers")).toMatch(/very busy/);
  });
});

it("only a refusal counts as refused", () => {
  expect(wasRefused(error("permission-denied"))).toBe(true);
  expect(wasRefused(error("unavailable"))).toBe(false);
  expect(wasRefused(null)).toBe(false);
});

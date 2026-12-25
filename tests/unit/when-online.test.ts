import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whenOnline } from "../../src/lib/when-online";

const connection = { onLine: true };
beforeEach(() => {
  connection.onLine = true;
  vi.stubGlobal("navigator", connection);
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

it("waits for the connection and tries again", async () => {
  connection.onLine = false;
  const request = vi.fn(async () => {
    if (!connection.onLine) throw new Error("offline");
    return "done";
  });
  const result = whenOnline(request);
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  // Back for a moment and gone again: keep waiting.
  window.dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  connection.onLine = true;
  window.dispatchEvent(new Event("online"));
  await expect(result).resolves.toBe("done");
  expect(request).toHaveBeenCalledTimes(3);
});

it("reports a failure that has nothing to do with the connection", async () => {
  const request = vi.fn(async () => Promise.reject(new Error("refused")));
  await expect(whenOnline(request)).rejects.toThrow("refused");
  expect(request).toHaveBeenCalledTimes(1);
});

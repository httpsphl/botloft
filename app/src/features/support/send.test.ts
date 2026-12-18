import { describe, expect, test, vi } from "vitest";
import type { BotloftApi } from "../../lib/api";
import { failureReason, reportSender, wellFormed } from "./send";

const HIGH = "\uD83D";
const LOW = "\uDE00";

describe("well-formed text", () => {
  test("keeps whole emoji and replaces a lone half", () => {
    expect(wellFormed("ok 😀")).toBe("ok 😀");
    expect(wellFormed(`cut ${HIGH}`)).toBe("cut \uFFFD");
    expect(wellFormed(`${LOW} start`)).toBe("\uFFFD start");
  });

  test("works also where the browser has no toWellFormed", () => {
    const native = Object.getOwnPropertyDescriptor(String.prototype, "toWellFormed");
    delete (String.prototype as { toWellFormed?: unknown }).toWellFormed;
    try {
      expect(wellFormed(`a${HIGH}b${LOW}😀`)).toBe("a\uFFFDb\uFFFD😀");
    } finally {
      if (native) {
        Object.defineProperty(String.prototype, "toWellFormed", native);
      }
    }
  });
});

test("a report goes out with no lone half of an emoji in the note or the details", async () => {
  const call = vi.fn(async () => null);
  const api = { call, connection: () => ({ kind: "open" }) } as unknown as BotloftApi;
  await reportSender(api, "problem")(`  note ${HIGH}  `, `details ${HIGH}`);
  expect(call).toHaveBeenCalledWith("cloud.support", {
    kind: "problem",
    text: "note \uFFFD",
    details: "details \uFFFD",
  });
  // What goes over the wire is JSON the service can read back.
  expect(JSON.stringify(call.mock.calls[0])).not.toMatch(/\\ud[89ab]/i);
});

test("while the app is not connected a report is refused at once, and nothing waits in line", async () => {
  const call = vi.fn(async () => null);
  for (const kind of ["connecting", "waiting"]) {
    const api = { call, connection: () => ({ kind }) } as unknown as BotloftApi;
    const failed = await reportSender(api, "message")("hi", "").catch((error: unknown) => error);
    expect(failureReason(failed)).toBe("unreachable");
  }
  expect(call).not.toHaveBeenCalled();
});

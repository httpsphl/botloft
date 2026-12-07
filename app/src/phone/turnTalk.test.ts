// Asking the computer for a tool call's detail and to stop an agent (spec
// 28.12): each answer finds its question, and one that never comes is a
// failure, not a wait forever.

import { afterEach, describe, expect, test, vi } from "vitest";
import type { FromPhone } from "../lib/protocol.gen";
import { TurnTalk } from "./turnTalk";

afterEach(() => {
  vi.useRealTimers();
});

function talk(sendable = true) {
  const sent: FromPhone[] = [];
  const turns = new TurnTalk(async (message) => {
    sent.push(message);
    return sendable;
  });
  return { turns, sent };
}

describe("the work of a turn, asked from the phone", () => {
  test("each detail comes back to the call that asked for it", async () => {
    const { turns, sent } = talk();
    const first = turns.toolDetail("itm_1");
    const second = turns.toolDetail("itm_2");
    await Promise.resolve();
    const [a, b] = sent;
    expect(a).toMatchObject({ t: "tool.detail", itemId: "itm_1" });
    expect(b).toMatchObject({ t: "tool.detail", itemId: "itm_2" });
    const req = (message: FromPhone | undefined) =>
      message?.t === "tool.detail" ? message.req : 0;

    turns.handle({ t: "tool.detail", req: req(b), ok: false, cut: false });
    turns.handle({ t: "tool.detail", req: req(a), ok: true, input: "{}", output: "x", cut: true });
    expect(await first).toEqual({ explanation: null, input: "{}", output: "x", cut: true });
    expect(await second).toBeNull();
  });

  test("Stop hears whether it could, by its own id", async () => {
    const { turns, sent } = talk();
    const stopping = turns.stop("bot_1");
    await Promise.resolve();
    const ask = sent[0];
    expect(ask).toMatchObject({ t: "stop", botId: "bot_1" });
    const clientId = ask?.t === "stop" ? ask.clientId : "";
    expect(turns.handle({ t: "chat.acted", clientId: "other", ok: true })).toBe(true);
    turns.handle({ t: "chat.acted", clientId, ok: false, reason: "not_found" });
    expect(await stopping).toEqual({ ok: false, reason: "not_found" });
  });

  test("nothing sent, or nothing heard in time, is a failure", async () => {
    expect(await talk(false).turns.stop("bot_1")).toEqual({ ok: false, reason: "offline" });
    expect(await talk(false).turns.toolDetail("itm_1")).toBeNull();

    vi.useFakeTimers();
    const { turns } = talk();
    const late = turns.toolDetail("itm_1");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await late).toBeNull();
  });

  test("a page that locks stops waiting at once", async () => {
    const { turns } = talk();
    const stopping = turns.stop("bot_1");
    const detail = turns.toolDetail("itm_1");
    await Promise.resolve();
    turns.dispose();
    expect(await stopping).toEqual({ ok: false, reason: "offline" });
    expect(await detail).toBeNull();
  });

  test("a reaction goes for the open conversation only", async () => {
    const sent: FromPhone[] = [];
    let open: string | undefined;
    const turns = new TurnTalk(
      async (message) => {
        sent.push(message);
        return true;
      },
      () => (open ? { botId: open, conversationId: `cnv_${open.slice(4)}` } : undefined),
    );
    expect(await turns.react("itm_1", "👍")).toEqual({ ok: false, reason: "not_found" });
    expect(sent).toEqual([]);

    open = "bot_1";
    const reacting = turns.react("itm_1", null);
    await Promise.resolve();
    const ask = sent[0];
    expect(ask).toMatchObject({ t: "react", botId: "bot_1", itemId: "itm_1", emoji: null });
    turns.handle({ t: "chat.acted", clientId: ask?.t === "react" ? ask.clientId : "", ok: true });
    expect(await reacting).toEqual({ ok: true });
  });

  test("other messages are left for the rest of the page", () => {
    expect(talk().turns.handle({ t: "todos", botId: "bot_1", todos: [] })).toBe(false);
  });
});

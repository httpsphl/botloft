import { describe, expect, test } from "vitest";
import type {
  ChatBody,
  ChatItem,
  KeyRequestStatus,
  Question,
  QuestionStatus,
} from "../../lib/protocol.gen";
import { chatRows, isWaiting, runParts, splitDraft } from "./rows";

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(2026, 8, 28, 9, 0).getTime();
let n = 0;

function item(body: ChatBody, at = start): ChatItem {
  n += 1;
  return {
    id: `cht_${n}`,
    botId: "bot_1",
    conversationId: "cnv_1",
    body,
    createdAt: at,
    updatedAt: at,
  };
}

const reply = (text: string, at?: number) => item({ kind: "reply", text }, at);
const tool = (name: string) =>
  item({
    kind: "tool",
    toolUseId: name,
    name,
    summary: "",
    explanation: null,
    input: "{}",
    status: "done",
    output: null,
    file: null,
    lines: null,
    waitMs: null,
  });
const turn = () =>
  item({
    kind: "turn",
    durationMs: 1000,
    tokens: null,
    costMicros: null,
    error: null,
    stopped: false,
    quiet: false,
  });
const inbound = (body: string, at?: number) =>
  item(
    {
      kind: "inbound",
      message: {
        id: `msg_${body}`,
        crewId: "crw_1",
        fromKind: "owner",
        fromBotId: null,
        toBotId: "bot_1",
        kind: "note",
        body,
        taskId: null,
        routineId: null,
        questionId: null,
        attachments: [],
        replyTo: null,
        createdAt: at ?? start,
      },
    },
    at,
  );

describe("chat rows", () => {
  test("a turn runs together until it ends, and messages stand alone", () => {
    const items = [inbound("hi"), reply("one"), tool("Read"), tool("Grep"), turn(), reply("two")];
    const rows = chatRows(items);
    expect(rows.map((row) => row.kind)).toEqual(["day", "inbound", "run", "run"]);
    const first = rows[2];
    expect(first?.kind === "run" && first.items.length).toBe(4);
    if (first?.kind === "run") {
      expect(runParts(first.items).map((part) => part.length)).toEqual([1, 2, 1]);
    }
  });

  test("a new day starts a new run under its date", () => {
    const rows = chatRows([reply("late", start), reply("early", start + DAY)]);
    expect(rows.map((row) => row.kind)).toEqual(["day", "run", "day", "run"]);
  });

  test("a pause in the talk gets a clock line, a long turn does not", () => {
    const later = start + 40 * 60 * 1000;
    const paused = chatRows([
      inbound("hi", start),
      reply("one", start + 1000),
      turn(),
      inbound("back", later),
    ]);
    expect(paused.map((row) => row.kind)).toEqual(["day", "inbound", "run", "time", "inbound"]);
    const working = chatRows([inbound("go", start), tool("Bash"), reply("done", later)]);
    expect(working.map((row) => row.kind)).toEqual(["day", "inbound", "run"]);
  });
});

describe("splitDraft", () => {
  test("cuts after the last finished block", () => {
    expect(splitDraft("One.\n\nTwo is still")).toEqual(["One.\n\n", "Two is still"]);
    expect(splitDraft("# Title\n\nFirst.\n\nSecond")).toEqual(["# Title\n\nFirst.\n\n", "Second"]);
  });

  test("keeps everything together until a block ends", () => {
    expect(splitDraft("Only one paragraph so far")).toEqual(["", "Only one paragraph so far"]);
    expect(splitDraft("One.\n\n")).toEqual(["", "One.\n\n"]);
  });

  test("does not cut inside a code fence", () => {
    const open = "Look:\n\n```ts\nconst a = 1;\n\nconst b = 2;";
    expect(splitDraft(open)).toEqual(["Look:\n\n", "```ts\nconst a = 1;\n\nconst b = 2;"]);
    const closed = `${open}\n\`\`\`\n\nAfter.`;
    expect(splitDraft(closed)[1]).toBe("After.");
  });

  test("does not cut before an indented line, which may belong to a list item", () => {
    expect(splitDraft("- item\n\n  more of it")).toEqual(["", "- item\n\n  more of it"]);
  });
});

describe("isWaiting", () => {
  const question = (status: QuestionStatus) =>
    item({ kind: "question", question: { status } as Question });
  const key = (status: KeyRequestStatus) =>
    item({ kind: "key_request", name: "OPENAI_API_KEY", why: "", status });

  test("open questions and keys wait for the owner, answered ones do not", () => {
    expect(isWaiting(question("open"))).toBe(true);
    expect(isWaiting(question("answered"))).toBe(false);
    expect(isWaiting(key("open"))).toBe(true);
    expect(isWaiting(key("saved"))).toBe(false);
    expect(isWaiting(reply("Done."))).toBe(false);
  });
});

import { describe, expect, test } from "vitest";
import { stamp } from "../../lib/format";
import { item, markdown, message, SECRET, START } from "./exportTestItems";

describe("plans, code blocks and repeated answers in a saved conversation", () => {
  test("a plan keeps its text and how it was answered; a key request never a value", () => {
    const planned = item({
      kind: "approval",
      approvalId: "apr_2",
      toolName: "ExitPlanMode",
      summary: "",
      explanation: null,
      input: JSON.stringify({ plan: "1. Book\n2. Pack" }),
      status: "denied",
      note: null,
      always: null,
    });
    const key = item({
      kind: "key_request",
      name: "FLIGHTS_API",
      why: "To see prices",
      status: "saved",
    });
    const text = markdown([planned, key]);
    expect(text).toContain(
      `### Plan by Scout · ${stamp(planned.createdAt)}\n\n1. Book\n2. Pack\n\n_Not approved_`,
    );
    expect(text).toContain(
      `### Scout asked for the key FLIGHTS_API · ${stamp(key.createdAt)}\n\nTo see prices\n\n_Saved_`,
    );
  });

  test("a plan whose input cannot be read is left out", () => {
    const cut = item({
      kind: "approval",
      approvalId: "apr_3",
      toolName: "ExitPlanMode",
      summary: "",
      explanation: null,
      input: `{"plan":"1. Book","allowedPrompts":[{"tool":"Bash","prompt":"${SECRET}`,
      status: "pending",
      note: null,
      always: null,
    });
    const text = markdown([cut]);
    expect(text).not.toContain(SECRET);
    expect(text).toContain("Nothing in this conversation yet.");
  });

  test("a code block left open does not swallow what comes after it", () => {
    const open = item({ kind: "inbound", message: message({ body: "Run this:\n```bash\nls" }) });
    const reply = item({ kind: "reply", text: "Done." });
    const text = markdown([open, reply]);
    expect(text).toContain("Run this:\n```bash\nls\n```\n\n### Scout ·");
    // Closed blocks stay as written.
    const closed = item({ kind: "reply", text: "```\ncode\n```" });
    expect(markdown([closed])).toContain("```\ncode\n```\n");
    expect(markdown([closed])).not.toContain("```\ncode\n```\n```");
  });

  test("a card answered again keeps the earlier answer as the owner's message", () => {
    const card = item({
      kind: "card",
      version: 2,
      title: "Budget",
      blocks: [],
      answer: { version: 2, button: null, text: "Approved", at: START },
    });
    const first = item({
      kind: "inbound",
      message: message({ body: "Cut the hotel", replyTo: { itemId: card.id, text: "Budget" } }),
    });
    const second = item({
      kind: "inbound",
      message: message({ body: "Approved", replyTo: { itemId: card.id, text: "Budget" } }),
    });
    const text = markdown([card, first, second]);
    expect(text).toContain(`### You · ${stamp(first.createdAt)}`);
    expect(text).toContain("Cut the hotel");
    expect(text).not.toContain(`### You · ${stamp(second.createdAt)}`);
    expect(text).toContain("**Answer:** Approved");
  });
});

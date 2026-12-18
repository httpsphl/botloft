import { describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import { stamp } from "../../lib/format";
import { item, markdown, message, NOW, question, SECRET, START } from "./exportTestItems";

describe("a conversation as Markdown", () => {
  test("starts with the agent, the period, when it was saved and what is left out", () => {
    const first = item({ kind: "reply", text: "Hello" });
    const last = item({ kind: "reply", text: "Bye" });
    const text = markdown([first, last]);
    expect(text.startsWith("# Scout — Trip plans\n\n")).toBe(true);
    expect(text).toContain(
      `From ${stamp(first.createdAt)} to ${stamp(last.createdAt)} · exported ${stamp(NOW)}`,
    );
    expect(text).toContain("not every step Scout took");
    expect(text).not.toContain(en.conversations.exportKept);
    expect(markdown([first], { forgets: true })).toContain(en.conversations.exportKept);
    expect(text.endsWith("Bye\n")).toBe(true);
  });

  test("an empty conversation still makes a file that says so", () => {
    const text = markdown([]);
    expect(text).toContain(`Exported ${stamp(NOW)}`);
    expect(text).toContain("Nothing in this conversation yet.");
  });

  test("each message says who and when, with its text as written", () => {
    const own = item({
      kind: "inbound",
      message: message({
        body: "I want **Lisbon** in March.",
        attachments: [
          { id: "att_1", name: "route.pdf", mediaType: "application/pdf", size: 3, path: "a" },
          { id: "att_2", name: "map.png", mediaType: "image/png", size: 3, path: "b" },
        ],
        replyTo: { itemId: "cht_0000", text: "Where to?" },
      }),
    });
    const reply = item({ kind: "reply", text: "Here are **three** options:\n\n- A\n- B" });
    const atlas = item({
      kind: "inbound",
      message: message({ fromKind: "bot", fromBotId: "bot_atlas", body: "Prices went up 5%." }),
    });
    const gone = item({
      kind: "inbound",
      message: message({ fromKind: "bot", fromBotId: "bot_gone", body: "Bye." }),
    });
    const system = item({
      kind: "inbound",
      message: message({ fromKind: "system", kind: "system", body: "A reminder." }),
    });
    const routine = item({
      kind: "inbound",
      message: message({ fromKind: "system", kind: "routine", routineId: "rtn_daily", body: "Go" }),
    });
    const text = markdown([own, reply, atlas, gone, system, routine]);
    expect(text).toContain(
      `### You · ${stamp(own.createdAt)}\n\n> In reply to: "Where to?"\n\nI want **Lisbon** in March.\n\nAttachments: route.pdf, map.png`,
    );
    expect(text).toContain(
      `### Scout · ${stamp(reply.createdAt)}\n\nHere are **three** options:\n\n- A\n- B`,
    );
    expect(text).toContain(`### Atlas · ${stamp(atlas.createdAt)}\n\nPrices went up 5%.`);
    expect(text).toContain(`### ${en.chat.inbound.goneBot} · ${stamp(gone.createdAt)}`);
    expect(text).toContain(`### Botloft · ${stamp(system.createdAt)}\n\nA reminder.`);
    expect(text).toContain(`### Routine: Daily prices · ${stamp(routine.createdAt)}\n\nGo`);
  });

  test("tools, their output, turns, quiet notices and other requests are left out", () => {
    const items = [
      item({
        kind: "tool",
        toolUseId: "toolu_1",
        name: "Bash",
        summary: "echo",
        explanation: null,
        input: JSON.stringify({ command: `echo ${SECRET}` }),
        status: "done",
        output: SECRET,
        file: null,
        lines: null,
        waitMs: null,
      }),
      item({
        kind: "approval",
        approvalId: "apr_1",
        toolName: "Bash",
        summary: "curl",
        explanation: null,
        input: JSON.stringify({ command: `curl -H ${SECRET}` }),
        status: "allowed",
        note: null,
        always: null,
      }),
      item({
        kind: "turn",
        durationMs: 10,
        tokens: null,
        costMicros: null,
        error: SECRET,
        stopped: false,
        quiet: false,
      }),
      item({ kind: "notice", level: "info", code: "compacted", text: SECRET }),
    ];
    const text = markdown(items);
    expect(text).not.toContain(SECRET);
    expect(text).toContain("Nothing in this conversation yet.");
  });

  test("shared files and warnings are kept, by name", () => {
    const shared = item({
      kind: "tool",
      toolUseId: "toolu_2",
      name: "mcp__botloft__share_file",
      summary: "",
      explanation: null,
      input: "{}",
      status: "done",
      output: JSON.stringify({
        shown: [
          { path: "C:/w/a.png", name: "a.png", folder: "", mediaType: "image/png", size: 1 },
          { path: "C:/w/b.pdf", name: "b.pdf", folder: "", mediaType: "application/pdf", size: 1 },
        ],
      }),
      file: null,
      lines: null,
      waitMs: null,
    });
    const cut = item({
      kind: "tool",
      toolUseId: "toolu_3",
      name: "mcp__botloft__share_file",
      summary: "",
      explanation: null,
      input: "{}",
      status: "done",
      output: `{"shown": [{"path": "C:/w/${SECRET}`,
      file: null,
      lines: null,
      waitMs: null,
    });
    const limit = item({ kind: "notice", level: "warning", code: "usage_limit", text: "" });
    const text = markdown([shared, cut, limit]);
    expect(text).toContain(`### Scout shared: a.png, b.pdf · ${stamp(shared.createdAt)}`);
    expect(text).not.toContain(SECRET);
    const warned = en.chat.notice.usageLimit;
    expect(text).toContain(`### Botloft · ${stamp(limit.createdAt)}\n\n${warned}`);
  });

  test("a question keeps its answer once, a dismissed one says so", () => {
    const asked = item({ kind: "question", question: question({}) });
    const answer = item({
      kind: "inbound",
      message: message({ body: "Yes", questionId: "qst_1" }),
    });
    const dismissed = item({
      kind: "question",
      question: question({ id: "qst_2", status: "dismissed", answer: null, options: [] }),
    });
    const note = item({
      kind: "question",
      question: question({ id: "qst_3", kind: "note", text: "Booked.", status: "open" }),
    });
    const text = markdown([asked, answer, dismissed, note]);
    expect(text).toContain(
      `### Scout asked · ${stamp(asked.createdAt)}\n\nDirect flight?\n\n- Yes\n- No\n\n**Answer:** Yes`,
    );
    expect(text).not.toContain(`### You · ${stamp(answer.createdAt)}`);
    expect(text).toContain("Direct flight?\n\n(dismissed)");
    expect(text).toContain(`### Scout left a note · ${stamp(note.createdAt)}\n\nBooked.`);
    expect(text).not.toContain("Booked.\n\n(not answered)");
  });

  test("a document keeps its kind, summary, blocks and answer; the answer is not repeated", () => {
    const doc = item({
      kind: "card",
      version: 1,
      title: "Trip budget",
      blocks: [
        { type: "heading", text: "Costs" },
        { type: "table", columns: ["Item", "Cost"], rows: [["Flight | return", "R$ 3.000"]] },
        { type: "chart", kind: "bar", labels: ["Mar"], series: [{ name: "Prices", values: [1] }] },
        { type: "checklist", items: [{ text: "Passport", done: true }] },
        { type: "buttons", buttons: [{ id: "ok", label: "Looks good" }] },
      ],
      answer: { version: 1, button: "ok", text: "Looks good", at: START },
      document: { kind: "report", summary: "Where the money goes." },
    });
    const pressed = item({
      kind: "inbound",
      message: message({ body: "Looks good", replyTo: { itemId: doc.id, text: "Trip budget" } }),
    });
    const text = markdown([doc, pressed]);
    expect(text).toContain(
      `### Document: Trip budget · ${stamp(doc.createdAt)}\n\n(Report) Where the money goes.\n\n#### Costs`,
    );
    expect(text).toContain("| Item | Cost |\n| --- | --- |\n| Flight \\| return | R$ 3.000 |");
    expect(text).toContain("[chart: Prices]");
    expect(text).toContain("- [x] Passport");
    expect(text).toContain("- Looks good\n\n**Answer:** Looks good");
    expect(text).not.toContain("### You");
  });
});

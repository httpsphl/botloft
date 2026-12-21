// Dev only: a morning's work between five research bots, for the preview.

import type { FakeBotloft } from "../lib/fake";
import type { BotId } from "../lib/protocol.gen";

/** A small bar chart, as a PNG the owner "attached". */
const CHART_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAmElEQVR42u3bQQmAMBiA0RWRtRFb7OxpEQxjFUvYQlgBG4z/MBDZgy/Bu3+ptUedEgJAgAABAvRFZ0nBAAECBAgQIECARpfLFQwQIECAAAECBAgQIECAAAECNAjo3nIwQIAAAQIECBAgQOOAlmMNBggQIECAAAECBAgQIECAAAECBAgQIECAAAGaEajWfdpcz65nQIAA/aoXK4mdiO7oCAwAAAAASUVORK5CYII=";

const SUMMARY = `Done. The summary is in \`shared/summaries/week-39.md\`.

**Highlights**

1. *Retrieval at scale*: hybrid search beats dense-only by 7 points on long documents.
2. *Agents that plan*: writing the plan down first cut tool calls by a third.
3. *Small evals*: fixed test sets drift less than sampled ones.

| Paper | Pages | Worth a deep read |
|---|---|---|
| Retrieval at scale | 14 | Yes |
| Agents that plan | 22 | Yes |
| Small evals | 9 | Maybe |

Your chart matches the numbers in the first paper. I asked @writer to turn this into the weekly report.`;

const PLAN = `## Cache the weekly report

The report is rebuilt on every visit, and Monday is when everyone opens it.

1. Build the report once when the week closes and save it in \`shared/cache/\`.
2. Serve the saved copy; rebuild it only when a source file changes.
3. Add a test that the saved copy matches a fresh build.

**Not changing:** the report's layout or its sources.`;

/** The kind of command an owner cannot read at a glance. */
const CHECK_LINKS = `cd "C:/Work/Research" && python - <<'EOF'
import re, urllib.request

text = open("week-39-report.md", encoding="utf-8").read()
for url in sorted(set(re.findall(r"https?://[^\\s)]+", text))):
    try:
        urllib.request.urlopen(url, timeout=10)
    except Exception as error:
        print("broken:", url, error)
EOF`;

interface Crew {
  scout: BotId;
  writer: BotId;
  reviewer: BotId;
  analyst: BotId;
  planner: BotId;
}

const MINUTE = 60 * 1000;

export function seedChats(fake: FakeBotloft, crew: Crew): void {
  const { chat, conversation: talk } = fake;
  const end = Date.now();
  const at = (minutesAgo: number) => {
    fake.now = end - minutesAgo * MINUTE;
  };

  at(95);
  void fake.call("messages.send", {
    botId: crew.scout,
    body: "Summarize the three newest papers in shared/inbox. Here's last week's chart for reference.",
    attachments: [{ name: "chart-week-38.png", mediaType: "image/png", data: CHART_PNG }],
  });
  const asked = fake.conversation.messages.at(-1);
  if (asked) {
    talk.read(talk.deliveryOf(asked.id).id);
  }
  at(94);
  const files = [
    ["Glob", "shared/inbox/*.pdf"],
    ["Read", "2026-09-27-retrieval.pdf"],
    ["Read", "2026-09-26-agents.pdf"],
    ["Read", "2026-09-25-evals.pdf"],
    ["Write", "week-39.md"],
  ] as const;
  for (const [name, summary] of files) {
    const file = name === "Write" ? "C:\\Work\\summaries\\week-39.md" : null;
    const call = chat.tool(crew.scout, name, {
      summary,
      input: JSON.stringify({ path: summary }),
      file,
    });
    chat.finish(call, name === "Write" ? "Wrote 42 lines" : "ok");
  }
  at(93);
  const made = fake.files;
  made.add(crew.scout, "week-39.md", {
    folder: "summaries",
    text: SUMMARY,
    writtenByBot: true,
    at: fake.now,
  });
  const papers = made.add(crew.scout, "papers.csv", {
    text: "paper,pages,deep_read\nRetrieval at scale,14,yes\nAgents that plan,22,yes\nSmall evals,9,maybe\n",
    at: fake.now + MINUTE,
  });
  const report = made.add(crew.scout, "week-39-report.docx", {
    text: "docx",
    at: fake.now + 2 * MINUTE,
  });
  const shared = chat.tool(crew.scout, "mcp__botloft__share_file", {
    summary: "week-39-report.docx, papers.csv",
    input: JSON.stringify({ files: [report.path, papers.path] }),
  });
  chat.finish(shared, JSON.stringify({ shown: [report, papers] }));
  at(92);
  chat.reply(crew.scout, SUMMARY);
  const memory = chat.tool(crew.scout, "Edit", {
    summary: "CLAUDE.md",
    file: `${fake.bot(crew.scout).workspace}\\CLAUDE.md`,
    input: JSON.stringify({
      old_string: "## The owner\n- Reads summaries on Monday",
      new_string:
        "## The owner\n- Reads summaries on Monday\n- Wants the chart checked against the papers\n- Prefers tables to long lists",
    }),
  });
  chat.finish(memory, "The file has been updated.");
  const handoff = chat.tool(crew.scout, "mcp__botloft__send_message", {
    summary: "@writer",
    input: JSON.stringify({ to: "writer", kind: "task", body: "Turn week-39.md into the report" }),
  });
  chat.finish(handoff, '{"ok":true}');

  at(91);
  const task = talk.task(crew.scout, crew.writer, { hops: 1 });
  const note = talk.say({
    from: crew.scout,
    to: crew.writer,
    kind: "task",
    taskId: task.id,
    body: "Turn shared/summaries/week-39.md into this week's report draft.",
  });
  talk.read(note.delivery.id);
  chat.turn(crew.scout, null, undefined, 184_000);
  at(90);
  chat.finish(chat.tool(crew.writer, "Read", { summary: "week-39.md" }), "42 lines");
  chat.reply(crew.writer, "Starting the draft. I'll keep the three highlights as sections.");
  const draft = "C:\\Work\\reports\\week-39-report.md";
  const outline = chat.tool(crew.writer, "Edit", {
    summary: "week-39-report.md",
    file: draft,
    input: JSON.stringify({
      file_path: draft,
      old_string: "# Week 39\n\nTODO: highlights",
      new_string:
        "# Week 39\n\n## Retrieval at scale\n## Agents that plan\n## Small evals\n\nSources: shared/summaries/week-39.md",
    }),
    lines: { added: 5, removed: 1 },
  });
  chat.finish(outline, "The file has been updated.");
  // Ends with a question, so 👍 or 👎 answers it (spec 8.9).
  chat.reply(
    crew.writer,
    "The outline is in. Writing the sections now.\n\nShould I add a short part on small evals too?",
  );
  chat.tool(crew.writer, "Write", { summary: "week-39-report.md" });

  at(40);
  const review = talk.task(crew.writer, crew.reviewer, { hops: 2 });
  const check = talk.say({
    from: crew.writer,
    to: crew.reviewer,
    kind: "task",
    taskId: review.id,
    body: "Check the numbers in section 2 against the sources.",
  });
  talk.read(check.delivery.id);
  at(39);
  chat.reply(crew.reviewer, "I'll run the link checker first, then compare each figure.");
  // A command with what the bot says it is for, and one without (spec 10.1).
  const why = "Opens every link in the report draft and lists the ones that no longer work";
  const links = JSON.stringify({ command: CHECK_LINKS, description: why });
  const flat = CHECK_LINKS.split(/\s+/).join(" ").slice(0, 160);
  chat.tool(crew.reviewer, "Bash", { summary: flat, explanation: why, input: links });
  // Each request says what the reviewer was working on (spec 10.7).
  const origin = {
    from: "task" as const,
    name: fake.bot(crew.writer).name,
    text: check.message.body,
    messageId: check.message.id,
  };
  const withOrigin = (item: ReturnType<typeof chat.ask>) => {
    if (item.body.kind === "approval") {
      chat.update(item.id, { ...item.body, origin });
    }
  };
  withOrigin(chat.ask(crew.reviewer, "Bash", flat, links, why));
  const figures = JSON.stringify({ command: "npm run compare-figures -- --section 2" });
  chat.tool(crew.reviewer, "Bash", {
    summary: "npm run compare-figures -- --section 2",
    input: figures,
  });
  withOrigin(chat.ask(crew.reviewer, "Bash", "npm run compare-figures -- --section 2", figures));
  at(12);
  const late = talk.say({
    from: crew.scout,
    to: crew.reviewer,
    body: "Two of the links in the draft moved; the new ones are in shared/links.md.",
  });
  talk.deliver(late.delivery.id, "dead", "the agent did not start in time");

  at(30);
  void fake.call("messages.send", {
    botId: crew.analyst,
    body: "Can you check the growth numbers in section 2?",
  });
  at(29);
  chat.finish(chat.tool(crew.analyst, "Read", { summary: "week-39-report.md" }), "118 lines");
  chat.add(crew.analyst, {
    kind: "notice",
    level: "error",
    code: "usage_limit",
    text: "The account reached its usage limit. Messages wait until it resets, and then the agent carries on where it stopped.",
  });
  chat.turn(crew.analyst, "rate_limit");
  // What carries the cut turn on once the limit resets (spec 7.3).
  talk.say({
    to: crew.analyst,
    body: "Your last turn stopped when the account reached its usage limit. This message comes once the limit resets: carry on with that work from where you stopped, without redoing what is already done. If it was finished, there is nothing more to do.",
  });

  at(8);
  void fake.call("messages.send", {
    botId: crew.planner,
    body: "The report pages are slow on Mondays. Plan a fix, but don't change anything yet.",
  });
  at(7);
  chat.finish(chat.tool(crew.planner, "Grep", { summary: "buildReport" }), "3 matches");
  const plan = JSON.stringify({ plan: PLAN });
  chat.tool(crew.planner, "ExitPlanMode", { summary: "Cache the weekly report", input: plan });
  chat.ask(crew.planner, "ExitPlanMode", "Cache the weekly report", plan);
  fake.now = end;
}

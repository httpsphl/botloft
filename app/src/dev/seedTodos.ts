// The preview's list of steps (spec 45): Writer works through the weekly
// report one step at a time, over and over, and an earlier turn of its kept
// the list it finished.

import type { FakeBotloft } from "../lib/fake";
import type { BotId, TodoItem } from "../lib/protocol.gen";

/** How long each step takes in the preview. */
const STEP_MS = 6000;

const STEPS: [subject: string, activeForm: string][] = [
  ["Read this week's notes", "Reading this week's notes"],
  ["Check the numbers with Analyst", "Checking the numbers with Analyst"],
  ["Draft the report", "Drafting the report"],
  ["Add the charts", "Adding the charts"],
  ["Send it for review", "Sending it for review"],
];

/** The list with the steps before `at` done and `at` under way. */
function listAt(at: number): TodoItem[] {
  return STEPS.map(([subject, activeForm], index) => ({
    id: String(index + 1),
    subject,
    activeForm,
    state: index < at ? "completed" : index === at ? "in_progress" : "pending",
  }));
}

export function seedTodos(fake: FakeBotloft, writer: BotId): void {
  fake.chat.add(writer, {
    kind: "turn",
    durationMs: 312_000,
    tokens: null,
    costMicros: 412_000,
    error: null,
    stopped: false,
    quiet: false,
    todos: listAt(STEPS.length),
  });
  let at = 2;
  fake.setTodos(writer, listAt(at));
  setInterval(() => {
    at = (at + 1) % (STEPS.length + 1);
    fake.setTodos(writer, listAt(at));
  }, STEP_MS);
}

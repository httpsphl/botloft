import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { ChatItem, TodoItem } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";
import { chatRows } from "./rows";

afterEach(cleanup);

const STEPS: TodoItem[] = [
  { id: "1", subject: "Read the code", activeForm: "Reading the code", state: "completed" },
  { id: "2", subject: "Run the tests", activeForm: "Running the tests", state: "in_progress" },
  { id: "3", subject: "Open the PR", activeForm: null, state: "pending" },
];

/** Scout at work on three steps, its chat open. */
async function working() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "busy");
  fake.setTodos(scout.id, STEPS);
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, scout };
}

const card = () => screen.getByRole("region", { name: "What Scout is working on" });
const steps = (within_: HTMLElement) =>
  within(within_)
    .getAllByRole("listitem")
    .map((step) => step.textContent);

describe("an agent's list of steps (spec 45)", () => {
  test("while the agent works, its steps show over the composer with where each stands", async () => {
    await working();
    const head = within(card()).getByRole("button", { expanded: true });
    expect(head.textContent).toContain("Tasks");
    expect(head.textContent).toContain("1 of 3 done");
    expect(steps(card())).toEqual([
      "Read the code (done)",
      "Running the tests (in progress)",
      "Open the PR (to do)",
    ]);
    const current = within(card()).getAllByRole("listitem")[1];
    expect(current?.getAttribute("aria-current")).toBe("step");
  });

  test("folded, the card keeps the step under way and the count", async () => {
    const { fake, scout } = await working();
    fireEvent.click(within(card()).getByRole("button", { expanded: true }));
    const head = within(card()).getByRole("button", { expanded: false });
    expect(head.textContent).toContain("Running the tests");
    expect(head.textContent).toContain("1 of 3");
    expect(within(card()).queryByRole("list")).toBeNull();
    // The next step moves the folded line along.
    act(() =>
      fake.setTodos(scout.id, [
        { ...STEPS[0], state: "completed" } as TodoItem,
        { ...STEPS[1], state: "completed" } as TodoItem,
        { ...STEPS[2], activeForm: "Opening the PR", state: "in_progress" } as TodoItem,
      ]),
    );
    expect(within(card()).getByRole("button", { expanded: false }).textContent).toContain(
      "Opening the PR",
    );
  });

  test("the card leaves when the turn ends, and the turn's line keeps the list", async () => {
    const { fake, scout } = await working();
    act(() => {
      fake.chat.add(scout.id, {
        kind: "turn",
        durationMs: 4200,
        tokens: null,
        costMicros: null,
        error: null,
        stopped: false,
        quiet: false,
        todos: STEPS,
      });
      fake.setBotState(scout.id, "idle");
    });
    expect(screen.queryByRole("region", { name: "What Scout is working on" })).toBeNull();
    const summary = await screen.findByRole("button", { name: "1 of 3 tasks done" });
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(summary);
    const list = summary.parentElement?.querySelector("ol") as HTMLElement;
    expect(steps(list)).toEqual([
      "Read the code (done)",
      "Run the tests (where it stopped)",
      "Open the PR (to do)",
    ]);
  });

  test("the conversation list and Home say the step under way", async () => {
    await working();
    expect(within(sidebar()).getByText("1/3 · Running the tests")).toBeTruthy();
  });
});

describe("the calls that keep the list (spec 45.2)", () => {
  const call = (name: string, input: object = {}): ChatItem =>
    ({
      id: `cht_${name}_${JSON.stringify(input).length}`,
      botId: "bot_1",
      conversationId: "cnv_1",
      body: {
        kind: "tool",
        toolUseId: "toolu_1",
        name,
        summary: "",
        explanation: null,
        input: JSON.stringify(input),
        status: "done",
        output: null,
        file: null,
        lines: null,
        waitMs: null,
      },
      createdAt: 1,
      updatedAt: 1,
    }) as ChatItem;

  test("stay out of the chat, with the search that loads only them", () => {
    const rows = chatRows([
      call("ToolSearch", { query: "select:TaskCreate,TaskUpdate" }),
      call("TaskCreate", { subject: "Read" }),
      call("TaskUpdate", { taskId: "1", status: "completed" }),
      call("TodoWrite", { todos: [] }),
      call("ToolSearch", { query: "select:TaskCreate,Read" }),
      call("Bash", { command: "npm test" }),
    ]);
    const shown = rows.flatMap((row) =>
      row.kind === "run"
        ? row.items.map((item) => (item.body.kind === "tool" ? item.body.name : ""))
        : [],
    );
    expect(shown).toEqual(["ToolSearch", "Bash"]);
  });
});

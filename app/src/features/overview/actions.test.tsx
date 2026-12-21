import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { OutsideAction } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { crewOpened, openBot, openPanel, renderApp } from "../../test/app";

afterEach(cleanup);

function action(change: Partial<OutsideAction> = {}): OutsideAction {
  return {
    itemId: "cht_1",
    conversationId: "cnv_1",
    kind: "command",
    toolName: "Bash",
    summary: "rm -rf build",
    failed: false,
    allowed: "already",
    at: Date.now(),
    ...change,
  };
}

async function openActions(actions: OutsideAction[], fail = false) {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  fake.changes.actions.set(scout.id, actions);
  if (fail) {
    fake.failNext("overview.actions", new RpcError(-32603, "internal error"));
  }
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  openPanel("Overview");
  const panel = await screen.findByRole("complementary", { name: "Overview of Scout" });
  return { fake, scout, panel };
}

const rows = async (panel: HTMLElement) =>
  within(
    await within(panel).findByRole("list", { name: "What Scout did outside its folders" }),
  ).getAllByRole("listitem");

describe("what the agent did outside its folders (spec 33.11)", () => {
  test("each action says what it was, what it was for and what the agent was working on", async () => {
    const { panel } = await openActions([
      action({
        itemId: "cht_2",
        kind: "connector",
        toolName: "mcp__claude_ai_Gmail__send_message",
        summary: "to ana@example.com",
        allowed: "owner",
        origin: { from: "owner", text: "Send the report to Ana", messageId: "msg_1" },
      }),
      action({
        explanation: "Deletes the old build",
        failed: true,
        origin: { from: "task", name: "Lead", text: "Clean up", messageId: "msg_2" },
      }),
      action({
        itemId: "cht_3",
        kind: "file",
        toolName: "Write",
        summary: "C:\\Users\\ana\\Desktop\\list.txt",
      }),
    ]);
    const listed = await rows(panel);
    expect(listed).toHaveLength(3);
    const [mail, rm, file] = listed as [HTMLElement, HTMLElement, HTMLElement];

    expect(within(mail).getByText("send message (Gmail)")).toBeDefined();
    expect(within(mail).getByText("to ana@example.com")).toBeDefined();
    expect(
      within(mail).getByText("Working on your message: “Send the report to Ana”"),
    ).toBeDefined();
    expect(within(mail).getByText("You allowed it")).toBeDefined();

    expect(within(rm).getByText("Run a command")).toBeDefined();
    const why = within(rm).getByText("Deletes the old build");
    expect(why.getAttribute("title")).toBe("Deletes the old build\nrm -rf build");
    expect(within(rm).getByText("Working on a task from Lead: “Clean up”")).toBeDefined();
    expect(within(rm).getByText("Already allowed").getAttribute("title")).toContain("a rule");
    expect(within(rm).getByText("Ended with an error")).toBeDefined();

    expect(within(file).getByText("Write a file")).toBeDefined();
    expect(within(file).getByText("Outside its folders")).toBeDefined();
    expect(within(file).queryByText(/^Working on/)).toBeNull();
    expect(within(file).queryByText("Ended with an error")).toBeNull();
  });

  test("says when the agent did nothing outside", async () => {
    const { panel } = await openActions([]);
    expect(
      await within(panel).findByText("Scout has done nothing outside its own folders."),
    ).toBeDefined();
  });

  test("a new reply reads them again", async () => {
    const { fake, scout, panel } = await openActions([]);
    await within(panel).findByText("Scout has done nothing outside its own folders.");
    fake.changes.actions.set(scout.id, [action()]);
    act(() => {
      const bot = fake.bot(scout.id);
      bot.lastReplyAt = Date.now();
      fake.changedBot(bot);
    });
    await waitFor(async () => expect(await rows(panel)).toHaveLength(1));
  });

  test("a read that fails says so", async () => {
    const { panel } = await openActions([], true);
    expect(
      await within(panel).findByText(
        "Could not read the actions. Botloft tries again in a moment.",
      ),
    ).toBeDefined();
  });
});

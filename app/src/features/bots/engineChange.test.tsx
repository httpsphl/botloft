import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { AgentKind } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

/** Scout, on `agent`, with its dialog open. */
async function editScout(agent: AgentKind, enabled: AgentKind[] = ["claude", "agy", "codex"]) {
  const fake = new FakeBotloft();
  fake.system = { ...fake.system, enabledAgents: enabled };
  const crew = fake.addCrew("Ops");
  const scout = fake.addBot(crew.id, "Scout");
  fake.bot(scout.id).agent = agent;
  fake.setBotState(scout.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("heading", { level: 1, name: "Scout" });
  fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
  return { fake, scout, dialog: within(screen.getByRole("dialog", { name: "Edit Scout" })) };
}

const engine = (dialog: ReturnType<typeof within>) =>
  dialog.getByLabelText("Runs on") as HTMLSelectElement;

describe("an agent goes on with another engine", () => {
  test("it says what goes along and to whom, then changes", async () => {
    const { fake, scout, dialog } = await editScout("claude");
    act(() => {
      fake.chat.add(scout.id, { kind: "reply", text: "The word is kiwi." });
    });
    expect(dialog.queryByRole("note")).toBeNull();
    fireEvent.change(engine(dialog), { target: { value: "codex" } });
    const note = dialog.getByRole("note").textContent;
    expect(note).toMatch(/Scout keeps its memory, chat and routines/);
    expect(note).toMatch(/takes the last ones along/);
    expect(note).toMatch(/Those messages go to OpenAI/);
    expect(note).toMatch(/It can still read any file/);
    // Claude's models are not that engine's.
    expect(dialog.queryByLabelText("Model")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(scout.id).agent).toBe("codex"));
    expect(fake.calls.some((call) => call.method === "bots.setModel")).toBe(false);
    // In the chat, and in the agent's line on the left.
    expect(await screen.findAllByText(/^On Codex from here on/)).toHaveLength(2);
  });

  test("on Claude Code it can start on a model picked at once", async () => {
    const { fake, scout, dialog } = await editScout("agy");
    expect(dialog.getByText("Run any command without asking")).toBeDefined();
    fireEvent.change(engine(dialog), { target: { value: "claude" } });
    // What only the other engine has goes.
    expect(dialog.queryByText("Run any command without asking")).toBeNull();
    fireEvent.change(dialog.getByLabelText("Model"), { target: { value: "sonnet" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(scout.id).model).toBe("sonnet"));
    expect(fake.bot(scout.id).agent).toBe("claude");
  });

  test("a working agent waits, and so does the choice", async () => {
    const { fake, scout, dialog } = await editScout("claude");
    act(() => fake.setBotState(scout.id, "busy"));
    expect(engine(dialog).disabled).toBe(true);
    expect(dialog.getByText(/You can change this when it is done/)).toBeDefined();
    act(() => fake.setBotState(scout.id, "idle"));
    expect(engine(dialog).disabled).toBe(false);
  });

  test("with only Claude Code there is no choice, but one left on another can go", async () => {
    const alone = await editScout("claude", ["claude"]);
    expect(alone.dialog.queryByLabelText("Runs on")).toBeNull();
    cleanup();
    const { dialog } = await editScout("codex", ["claude"]);
    const options = [...engine(dialog).options].map((option) => option.value);
    expect(options).toEqual(["claude", "codex"]);
  });
});

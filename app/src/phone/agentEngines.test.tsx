// The engine and the model of an agent from the phone (spec 28.16): every
// engine the computer says it can run on, each under its logo.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { ChatLine, EngineModels, PhoneAgent } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);
// A chat the test before left open takes its step back a moment after.
beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 20));
  history.replaceState(null, "");
});

const line: ChatLine = {
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "Done", tool: null, at: 100 },
};

const plain = { efforts: [], effort: null, description: null };
const CLAUDE: EngineModels = { agent: "claude", models: [] };
const AGY: EngineModels = {
  agent: "agy",
  models: [
    { ...plain, id: "gemini-4-neon-low", name: "Gemini Neon (Low)" },
    { ...plain, id: "gemini-4-neon-high", name: "Gemini Neon (High)" },
  ],
};
const CODEX: EngineModels = {
  agent: "codex",
  models: [
    { ...plain, id: "gpt-6-luna", name: "GPT-6-Luna", efforts: ["low", "medium"], effort: "low" },
  ],
};

/** The sheet of an agent with `settings`. */
async function sheet(settings: Partial<PhoneAgent>) {
  const phone = new FakePhone();
  phone.agents.of.bot_1 = { ...phone.agents.settingsOf("bot_1"), ...settings };
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
  const open = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Settings of Scout" }));
    const dialog = screen.getByRole("dialog", { name: "Settings of Scout" });
    await waitFor(() => expect(within(dialog).queryByText("Reading the settings…")).toBeNull());
    return dialog;
  };
  return { phone, open };
}

const changes = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "setAgent").map((call) => call.args[1]);

test("a model of another engine takes the agent there, after saying what that means", async () => {
  const { phone, open } = await sheet({ effort: "high", engines: [CLAUDE, AGY, CODEX] });
  const dialog = await open();
  const agy = within(dialog).getByRole("group", { name: "Antigravity" });
  expect(agy.querySelector("[data-engine-logo=agy]")).not.toBeNull();
  // What it is for, not its efforts.
  const neon = within(agy).getByRole("radio", { name: /^Gemini Neon.*many steps/ });
  fireEvent.click(neon);

  const asked = await screen.findByRole("dialog", { name: "Move Scout to Antigravity?" });
  expect(changes(phone)).toEqual([]);
  fireEvent.click(within(asked).getByRole("button", { name: "Move" }));
  // The effort it had goes along.
  await waitFor(() =>
    expect(changes(phone)).toEqual([{ runsOn: { agent: "agy", model: "gemini-4-neon-high" } }]),
  );
  await waitFor(() =>
    expect(within(agy).getByRole("radio", { name: /^Gemini Neon/ })).toHaveProperty(
      "checked",
      true,
    ),
  );
});

test("on Antigravity each effort is a model of its own", async () => {
  const { phone, open } = await sheet({
    agent: "agy",
    agentModel: "gemini-4-neon-high",
    engines: [AGY],
  });
  const dialog = await open();
  const effort = within(dialog).getByRole("group", { name: "Effort" });
  expect(within(effort).getAllByRole("radio")).toHaveLength(2);
  expect(within(effort).getByRole("radio", { name: /^High/ })).toHaveProperty("checked", true);
  fireEvent.click(within(effort).getByRole("radio", { name: /^Low/ }));
  await waitFor(() =>
    expect(changes(phone)).toEqual([{ runsOn: { agent: "agy", model: "gemini-4-neon-low" } }]),
  );
});

test("on Codex the efforts are the ones its model takes", async () => {
  const { phone, open } = await sheet({
    agent: "codex",
    agentModel: "gpt-6-luna",
    engines: [CODEX],
  });
  const dialog = await open();
  const effort = within(dialog).getByRole("group", { name: "Effort" });
  // The recommended one, and the two it takes.
  expect(within(effort).getAllByRole("radio")).toHaveLength(3);
  fireEvent.click(within(effort).getByRole("radio", { name: /^Medium/ }));
  await waitFor(() => expect(changes(phone)).toEqual([{ effort: "medium" }]));
});

test("while it works, only its own engine's models can be picked", async () => {
  const { phone, open } = await sheet({ engines: [CLAUDE, AGY] });
  act(() => phone.receive({ t: "state", botId: "bot_1", state: "busy" }));
  const dialog = await open();
  const agy = within(dialog).getByRole("group", { name: "Antigravity" });
  for (const model of within(agy).getAllByRole("radio")) {
    expect(model).toHaveProperty("disabled", true);
  }
  const claude = within(dialog).getByRole("group", { name: "Claude Code" });
  expect(within(claude).getByRole("radio", { name: /Haiku/ })).toHaveProperty("disabled", false);
});

test("an older computer changes the model of another engine only there", async () => {
  const { open } = await sheet({ agent: "agy" });
  const dialog = await open();
  expect(within(dialog).getByText("Scout's model changes on your computer.")).toBeTruthy();
});

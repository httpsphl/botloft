// An agent's settings from its chat (spec 28.16): the button beside its
// name opens a sheet to pause or resume it and, on Claude Code, to pick its
// model and effort.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine } from "../lib/protocol.gen";
import { AFTER } from "../test/models";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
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

async function chat(setUp?: (phone: FakePhone) => void) {
  const phone = new FakePhone();
  setUp?.(phone);
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
  return phone;
}

/** Opens the sheet and waits for the settings. */
async function sheet() {
  fireEvent.click(screen.getByRole("button", { name: "Settings of Scout" }));
  const dialog = screen.getByRole("dialog", { name: "Settings of Scout" });
  await waitFor(() => expect(within(dialog).queryByText("Reading the settings…")).toBeNull());
  return dialog;
}

const changes = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "setAgent").map((call) => call.args);

describe("an agent's settings from its chat", () => {
  test("pauses it and resumes it, and its line says so", async () => {
    const phone = await chat();
    const dialog = await sheet();
    expect(phone.calls.some((call) => call.method === "agentSettings")).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Pause Scout" }));
    await waitFor(() => within(dialog).getByRole("button", { name: "Resume Scout" }));
    expect(within(dialog).getByText(/Scout is paused/)).toBeTruthy();
    expect(phone.getState().chats[0]?.paused).toBe(true);
    // The list under the chat says so before the agent has stopped.
    expect(screen.getByText("Paused")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Resume Scout" }));
    await waitFor(() => within(dialog).getByRole("button", { name: "Pause Scout" }));
    expect(phone.getState().chats[0]?.paused).toBe(false);
    expect(changes(phone)).toEqual([
      ["bot_1", { paused: true }],
      ["bot_1", { paused: false }],
    ]);
  });

  test("picks the model and the effort, one at a time", async () => {
    const phone = await chat();
    const dialog = await sheet();
    const model = within(dialog).getByRole("group", { name: "Model" });
    const effort = within(dialog).getByRole("group", { name: "Effort" });
    expect(within(model).getByRole("radio", { name: /Plan default/ })).toHaveProperty(
      "checked",
      true,
    );

    fireEvent.click(within(model).getByRole("radio", { name: /^Opus/ }));
    await waitFor(() =>
      expect(within(model).getByRole("radio", { name: /^Opus/ })).toHaveProperty("checked", true),
    );
    fireEvent.click(within(effort).getByRole("radio", { name: /High/ }));
    await waitFor(() =>
      expect(within(effort).getByRole("radio", { name: /^High/ })).toHaveProperty("checked", true),
    );
    expect(changes(phone)).toEqual([
      ["bot_1", { model: "opus" }],
      ["bot_1", { effort: "high" }],
    ]);
    expect(phone.agents.of.bot_1).toMatchObject({ model: "opus", effort: "high" });
    // Idle, the change needs no word on when it takes hold.
    expect(within(dialog).queryByRole("status")).toBeNull();
  });

  test("lists the account's models, with the version it stayed on", async () => {
    const phone = await chat((fake) => {
      fake.agents.of.bot_1 = {
        ...fake.agents.settingsOf("bot_1"),
        model: "opus",
        modelVersion: "claude-opus-5-5",
        models: AFTER,
      };
    });
    const dialog = await sheet();
    const model = within(dialog).getByRole("group", { name: "Model" });
    expect(within(model).getByRole("radio", { name: /^Opus 5\.5/ })).toHaveProperty(
      "checked",
      true,
    );
    expect(within(model).getByText("Previous versions")).toBeTruthy();
    fireEvent.click(within(model).getByRole("radio", { name: /^Opus 5\.6/ }));
    await waitFor(() =>
      expect(within(model).getByRole("radio", { name: /^Opus 5\.6/ })).toHaveProperty(
        "checked",
        true,
      ),
    );
    expect(changes(phone)).toEqual([["bot_1", { model: "opus" }]]);
  });

  test("while it works, says the model changes when it finishes", async () => {
    const phone = await chat();
    act(() => phone.receive({ t: "state", botId: "bot_1", state: "busy" }));
    const dialog = await sheet();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Haiku/ }));
    await waitFor(() =>
      expect(within(dialog).getByRole("status").textContent).toBe(
        "Scout switches to Haiku when it finishes what it's doing.",
      ),
    );
  });

  test("a change that does not go through says why and keeps the old one", async () => {
    await chat((fake) => {
      fake.agents.answer = { ok: false, reason: "rate_limited" };
    });
    const dialog = await sheet();
    fireEvent.click(within(dialog).getByRole("radio", { name: /Sonnet/ }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toBe(
        "Too many changes in a row. Wait a minute and try again.",
      ),
    );
    expect(within(dialog).getByRole("radio", { name: /Plan default/ })).toHaveProperty(
      "checked",
      true,
    );
  });

  test("settings that do not come offer another try", async () => {
    const phone = await chat();
    phone.sendable = false;
    fireEvent.click(screen.getByRole("button", { name: "Settings of Scout" }));
    const dialog = screen.getByRole("dialog", { name: "Settings of Scout" });
    await waitFor(() => within(dialog).getByText("Could not read the settings."));
    phone.sendable = true;
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    await waitFor(() => within(dialog).getByRole("button", { name: "Pause Scout" }));
  });

  test("on another engine, only the pause; a paused crew sends to the computer", async () => {
    await chat((fake) => {
      fake.agents.of.bot_1 = {
        ...fake.agents.settingsOf("bot_1"),
        agent: "codex",
        crewPaused: true,
      };
    });
    const dialog = await sheet();
    expect(within(dialog).getByText("Scout's model changes on your computer.")).toBeTruthy();
    expect(within(dialog).getByText(/The crew Ops is paused/)).toBeTruthy();
    expect(within(dialog).queryByRole("group", { name: "Model" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Pause Scout/ })).toBeNull();
  });

  test("for a computer that does not take them, there is no button", async () => {
    await chat((fake) =>
      fake.set({
        computerApp: { version: "0.25.0", caps: PAGE_CAPS.filter((cap) => cap !== "control") },
      }),
    );
    expect(screen.queryByRole("button", { name: "Settings of Scout" })).toBeNull();
  });
});

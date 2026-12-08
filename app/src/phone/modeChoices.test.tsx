// An agent's mode from its sheet on the phone (spec 28.5, 28.16): with the
// PIN's powers it changes, after the PIN again and, to let it do anything,
// after asking; without them it only shows the mode and how to get them.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { FakeLock } from "./fakeLock";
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

/** The agent's sheet, on a phone whose powers are on or off. */
async function sheet(powers: boolean, lock: FakeLock) {
  const phone = new FakePhone();
  phone.set({ computerApp: { version: "0.26.0", caps: [...PAGE_CAPS], powers } });
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} lock={lock} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Settings of Scout" }));
  const dialog = screen.getByRole("dialog", { name: "Settings of Scout" });
  await waitFor(() => expect(within(dialog).queryByText("Reading the settings…")).toBeNull());
  return { phone, dialog };
}

function lockWith(pin: boolean, typedLately = true): FakeLock {
  const lock = new FakeLock();
  if (pin) {
    lock.pin = "123456";
    lock.state_ = "on";
  }
  lock.typed = typedLately;
  return lock;
}

const changes = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "setAgent").map((call) => call.args);

describe("an agent's mode from the phone", () => {
  test("changes with the PIN's powers, after the PIN again", async () => {
    const { phone, dialog } = await sheet(true, lockWith(true, false));
    const plan = within(dialog).getByRole("radio", { name: /^Plan ?Scout makes a plan/ });
    expect(
      (within(dialog).getByRole("radio", { name: /^Auto ?Scout decides/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.click(plan);
    const pin = await screen.findByRole("dialog", { name: "Your PIN, to go on" });
    fireEvent.change(within(pin).getByLabelText("PIN"), { target: { value: "123456" } });
    fireEvent.click(within(pin).getByRole("button", { name: "Go on" }));
    await waitFor(() => expect(changes(phone)).toEqual([["bot_1", { mode: "plan" }]]));
    await waitFor(() => expect((plan as HTMLInputElement).checked).toBe(true));
  });

  test("asks before letting the agent do anything", async () => {
    const { phone, dialog } = await sheet(true, lockWith(true));
    fireEvent.click(within(dialog).getByRole("radio", { name: /^Bypass permissions/ }));
    const ask = await screen.findByRole("dialog", {
      name: "Let Scout do anything without asking?",
    });
    expect(changes(phone)).toEqual([]);
    fireEvent.click(within(ask).getByRole("button", { name: "Turn on" }));
    await waitFor(() =>
      expect(changes(phone)).toEqual([["bot_1", { mode: "bypass_permissions" }]]),
    );
  });

  test("without the powers, shows the mode and how to get them", async () => {
    const { phone, dialog } = await sheet(false, lockWith(false));
    expect(within(dialog).queryByRole("radio", { name: /^Plan ?Scout makes a plan/ })).toBeNull();
    expect(within(dialog).getByText("Auto")).toBeTruthy();
    expect(
      within(dialog).getByText(/With a PIN on this phone, you could change the mode/),
    ).toBeTruthy();
    expect(changes(phone)).toEqual([]);
  });
});

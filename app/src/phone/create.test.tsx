// Creating an agent and a routine from the phone (spec 28.19): a "+" at the
// top of Chats and of Routines, from a computer that creates; with the
// PIN's powers it makes them, after the PIN again when it is not fresh;
// without them the sheet says why.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneCrew } from "../lib/protocol.gen";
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

const mark = (id: string, name: string, change: Partial<PhoneCrew> = {}): PhoneCrew => ({
  id,
  name,
  color: null,
  logo: null,
  tone: null,
  background: null,
  ...change,
});

const line = (botId: string, name: string, crewId: string): ChatLine => ({
  botId,
  name,
  color: "#aabbcc",
  crew: "Ops",
  crewId,
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "Done", tool: null, at: 100 },
});

function lockWith(pin: boolean, typedLately = true): FakeLock {
  const lock = new FakeLock();
  if (pin) {
    lock.pin = "123456";
    lock.state_ = "on";
  }
  lock.typed = typedLately;
  return lock;
}

/** The phone on a tab, with a crew, the Maker and two agents. */
function phoneOn(
  tab: "Chats" | "Routines",
  { powers = true, caps = [...PAGE_CAPS], lock = lockWith(true) } = {},
) {
  const phone = new FakePhone();
  phone.set({ computerApp: { version: "0.26.0", caps, powers } });
  phone.receive({ t: "crew.mark", crew: mark("crw_m", "Maker", { maker: true }) });
  phone.receive({ t: "crew.mark", crew: mark("crw_o", "Ops") });
  phone.receive({
    t: "chats",
    bots: [line("bot_1", "Scout", "crw_o"), line("bot_m", "Maker", "crw_m")],
    first: true,
  });
  render(<PhoneApp api={phone} lock={lock} />);
  fireEvent.click(screen.getByRole("tab", { name: new RegExp(tab) }));
  return phone;
}

const created = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "create").map((call) => call.args[0]);

describe("a new agent from the phone", () => {
  test("is made in the crew with the PIN's powers, and its chat opens", async () => {
    const phone = phoneOn("Chats");
    fireEvent.click(screen.getByRole("button", { name: "New agent" }));
    const sheet = screen.getByRole("dialog", { name: "New agent" });
    const crew = within(sheet).getByLabelText("Crew") as HTMLSelectElement;
    // Not the Maker's crew; none makes an assistant of its own.
    expect([...crew.options].map((option) => option.text)).toEqual(["Ops", "None (an assistant)"]);
    expect(crew.value).toBe("crw_o");
    const create = within(sheet).getByRole("button", { name: "Create" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(within(sheet).getByLabelText("Name"), { target: { value: " Lia " } });
    fireEvent.change(within(sheet).getByLabelText("Role"), { target: { value: "Writes posts" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Cat" }));
    fireEvent.click(create);
    await waitFor(() =>
      expect(created(phone)).toEqual([
        {
          kind: "agent",
          crewId: "crw_o",
          name: "Lia",
          role: "Writes posts",
          instructions: "",
          shape: "cat",
        },
      ]),
    );
    await waitFor(() => expect(phone.getState().convo?.botId).toBe("bot_new1"));
    expect(screen.queryByRole("dialog", { name: "New agent" })).toBeNull();
  });

  test("with no crew is an assistant, after the PIN again", async () => {
    const phone = phoneOn("Chats", { lock: lockWith(true, false) });
    fireEvent.click(screen.getByRole("button", { name: "New agent" }));
    const sheet = screen.getByRole("dialog", { name: "New agent" });
    fireEvent.change(within(sheet).getByLabelText("Crew"), { target: { value: "" } });
    fireEvent.change(within(sheet).getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.click(within(sheet).getByRole("button", { name: /#FF7A59/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Create" }));
    const pin = await screen.findByRole("dialog", { name: "Your PIN, to go on" });
    expect(created(phone)).toEqual([]);
    fireEvent.change(within(pin).getByLabelText("PIN"), { target: { value: "123456" } });
    fireEvent.click(within(pin).getByRole("button", { name: "Go on" }));
    await waitFor(() => expect(created(phone)).toHaveLength(1));
    const [made] = created(phone) as { crewId?: string; color?: string }[];
    expect(made?.crewId).toBeUndefined();
    expect(made?.color).toBe("#FF7A59");
  });

  test("stays open with the computer's reason when it is refused", async () => {
    const phone = phoneOn("Chats");
    phone.making.answer = { ok: false, reason: "invalid" };
    fireEvent.click(screen.getByRole("button", { name: "New agent" }));
    const sheet = screen.getByRole("dialog", { name: "New agent" });
    fireEvent.change(within(sheet).getByLabelText("Name"), { target: { value: "Lia" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Create" }));
    expect((await within(sheet).findByRole("alert")).textContent).toBe("Check what you filled in.");
    expect(phone.getState().convo).toBeNull();
  });

  test("without the PIN, the sheet says how to get it", () => {
    const phone = phoneOn("Chats", { powers: false, lock: lockWith(false) });
    fireEvent.click(screen.getByRole("button", { name: "New agent" }));
    const sheet = screen.getByRole("dialog", { name: "New agent" });
    within(sheet).getByText(/Turn on the PIN in More/);
    expect(within(sheet).queryByLabelText("Name")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Create" })).toBeNull();
    expect(created(phone)).toEqual([]);
  });

  test("a computer that does not create shows no +", () => {
    phoneOn("Chats", { caps: PAGE_CAPS.filter((cap) => cap !== "create") });
    expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  });
});

describe("a new routine from the phone", () => {
  test("is made for the agent picked, every two hours", async () => {
    const phone = phoneOn("Routines");
    fireEvent.click(screen.getByRole("button", { name: "New routine" }));
    const sheet = screen.getByRole("dialog", { name: "New routine" });
    const agent = within(sheet).getByLabelText("Agent") as HTMLSelectElement;
    expect([...agent.options].map((option) => option.text)).toEqual(["Scout"]);
    fireEvent.change(within(sheet).getByLabelText("Name"), { target: { value: "Inbox" } });
    fireEvent.change(within(sheet).getByLabelText("What should Scout do?"), {
      target: { value: "Sort the inbox" },
    });
    fireEvent.change(within(sheet).getByLabelText("When"), { target: { value: "interval" } });
    fireEvent.change(within(sheet).getByRole("spinbutton"), { target: { value: "2" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Create" }));
    await waitFor(() =>
      expect(created(phone)).toEqual([
        {
          kind: "routine",
          botId: "bot_1",
          name: "Inbox",
          prompt: "Sort the inbox",
          schedule: { kind: "interval", minutes: 120 },
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New routine" })).toBeNull());
  });

  test("on chosen days needs one, and the computer's reason shows", async () => {
    const phone = phoneOn("Routines");
    phone.making.answer = { ok: false, reason: "once_past" };
    fireEvent.click(screen.getByRole("button", { name: "New routine" }));
    const sheet = screen.getByRole("dialog", { name: "New routine" });
    fireEvent.change(within(sheet).getByLabelText("Name"), { target: { value: "Inbox" } });
    fireEvent.change(within(sheet).getByLabelText("What should Scout do?"), {
      target: { value: "Sort the inbox" },
    });
    fireEvent.change(within(sheet).getByLabelText("When"), { target: { value: "days" } });
    const create = within(sheet).getByRole("button", { name: "Create" }) as HTMLButtonElement;
    // Monday starts picked; without it there is no day.
    const monday = within(sheet).getByRole("button", { name: "Monday" });
    fireEvent.click(monday);
    expect(create.disabled).toBe(true);
    fireEvent.click(monday);
    fireEvent.click(create);
    expect((await within(sheet).findByRole("alert")).textContent).toBe(
      "That time has already passed.",
    );
    expect(created(phone)).toEqual([
      expect.objectContaining({ schedule: { kind: "weekly", days: [1], time: "09:00" } }),
    ]);
  });
});

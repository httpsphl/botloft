// An agent's card answered from the phone (spec 8.11, 28.12): a button or
// the form answers the version on screen, the card comes back with what
// was chosen, and a version that moved on says so.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneItem } from "../lib/protocol.gen";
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
  last: { kind: "reply", text: "Publish?", tool: null, at: 100 },
};

const buttons: PhoneItem = {
  kind: "reply",
  id: "cht_b",
  at: 1,
  text: "**Publish?**\n\nThe post is ready.",
  cut: false,
  card: {
    version: 2,
    buttons: [
      { id: "publish", label: "Publish" },
      { id: "wait", label: "Wait a day" },
    ],
  },
};

const form: PhoneItem = {
  kind: "reply",
  id: "cht_f",
  at: 2,
  text: "**The trip**",
  cut: false,
  card: {
    version: 1,
    buttons: [],
    form: {
      submit: "Book",
      fields: [
        { id: "city", label: "City", kind: "text", options: [], required: true },
        {
          id: "room",
          label: "Room",
          kind: "choice",
          options: ["Single", "Double"],
          required: false,
        },
        { id: "hotel", label: "Breakfast", kind: "check", options: [], required: false },
      ],
    },
  },
};

async function chat(items: PhoneItem[], setUp?: (phone: FakePhone) => void) {
  const phone = new FakePhone();
  setUp?.(phone);
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
  const ask = phone.asked.find((one) => one.t === "history");
  const req = ask?.t === "history" ? ask.req : 0;
  act(() => phone.receive({ t: "history", req, botId: "bot_1", items, more: false, done: true }));
  return phone;
}

const acts = (phone: FakePhone) =>
  phone.calls.filter((call) => call.method === "actOnCard").map((call) => call.args);

describe("an agent's card on the phone", () => {
  test("a button answers the version on screen, and the card says what was chosen", async () => {
    const phone = await chat([buttons]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(acts(phone)).toEqual([["cht_b", 2, { button: "publish" }]]));
    expect(await screen.findByText("You chose “Publish”")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Wait a day" })).toBeNull();
  });

  test("the form sends its values once what is required is filled in", async () => {
    const phone = await chat([form]);
    const book = screen.getByRole("button", { name: "Book" }) as HTMLButtonElement;
    expect(book.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^City/), { target: { value: "Lisbon" } });
    fireEvent.change(screen.getByLabelText("Room"), { target: { value: "Double" } });
    fireEvent.click(screen.getByLabelText("Breakfast"));
    fireEvent.click(book);
    await waitFor(() =>
      expect(acts(phone)).toEqual([
        ["cht_f", 1, { form: { city: "Lisbon", room: "Double", hotel: "true" } }],
      ]),
    );
    expect(await screen.findByText("You sent the form")).toBeTruthy();
  });

  test("a version that moved on says so, and the buttons stay", async () => {
    await chat([buttons], (phone) => {
      phone.cards.answer = { ok: false, reason: "changed" };
    });
    fireEvent.click(screen.getByRole("button", { name: "Wait a day" }));
    expect(
      await screen.findByText(
        "Scout changed this card, or it was answered already. Look at it again.",
      ),
    ).toBeTruthy();
    expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  test("an answered card shows what was chosen, and a card from an older computer is only read", async () => {
    const answered: PhoneItem = {
      ...buttons,
      card: { version: 2, buttons: [], answered: { button: "Wait a day", at: Date.now() } },
    };
    const old: PhoneItem = { kind: "reply", id: "cht_o", at: 3, text: "**Old card**", cut: false };
    await chat([answered, old]);
    expect(screen.getByText("You chose “Wait a day”")).toBeTruthy();
    expect(screen.getByText("Old card")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  });
});

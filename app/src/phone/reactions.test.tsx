// Reactions and replies on the phone (spec 28.12, 8.9, 9.3): a long press
// on what the agent wrote opens a sheet to react, reply or copy; the
// reaction shows under the reply, and the reply goes with the message.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneItem } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line: ChatLine = {
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "reply", text: "Shall I post it?", tool: null, at: 100 },
};

const items: PhoneItem[] = [
  { kind: "reply", id: "itm_r", at: 1, text: "Here is **the plan**. Shall I post it?", cut: false },
  { kind: "bot_message", id: "itm_m", at: 2, from: "Writer", text: "Draft ready", cut: false },
];

async function chat(setUp?: (phone: FakePhone) => void) {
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

/** A long press, as the browser reports it. */
function press(text: string) {
  fireEvent.contextMenu(screen.getByText(text));
}

describe("a long press on what the agent wrote", () => {
  test("reacts, and the reaction shows under the reply until taken off", async () => {
    const phone = await chat();
    press("the plan");
    const sheet = screen.getByRole("dialog", { name: "What Scout wrote" });
    expect(within(sheet).getByText(/answers the question now/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "❤️" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(phone.calls).toContainEqual({ method: "react", args: ["itm_r", "❤️"] });

    // The mark opens the sheet with the reaction on; a tap takes it off.
    fireEvent.click(screen.getByRole("button", { name: "Your reaction: ❤️" }));
    const again = screen.getByRole("dialog");
    const heart = within(again).getByRole("button", { name: "❤️" });
    expect(heart.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(heart);
    await waitFor(() => expect(screen.queryByRole("button", { name: /Your reaction/ })).toBeNull());
  });

  test("a reaction that does not go says so and keeps the sheet", async () => {
    await chat((fake) => {
      fake.reactAnswer = { ok: false, reason: "failed" };
    });
    press("the plan");
    fireEvent.click(screen.getByRole("button", { name: "👍" }));
    expect(await screen.findByText("Could not save the reaction")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  test("replies: the quote waits over the box and goes with the message", async () => {
    const phone = await chat();
    press("Draft ready");
    const sheet = screen.getByRole("dialog", { name: "What Writer wrote" });
    // Another agent's message takes no reaction.
    expect(within(sheet).queryByRole("button", { name: "❤️" })).toBeNull();
    fireEvent.click(within(sheet).getByRole("button", { name: "Reply" }));

    expect(screen.getByText("Replying to Writer")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: /Message to Scout/ }), {
      target: { value: "Looks good" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(phone.asked).toContainEqual(
        expect.objectContaining({ t: "send", text: "Looks good", replyTo: "itm_m" }),
      ),
    );
    expect(screen.queryByText("Replying to Writer")).toBeNull();
    expect(screen.getAllByText("Draft ready")).toHaveLength(2);
  });

  test("the quote can be let go before sending", async () => {
    await chat();
    press("the plan");
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel the reply" }));
    expect(screen.queryByText("Replying to Scout")).toBeNull();
  });

  test("a computer without reactions leaves only copying", async () => {
    await chat((fake) => {
      fake.set({
        computerApp: { version: "0.24.0", caps: PAGE_CAPS.filter((cap) => cap !== "reactions") },
      });
    });
    press("the plan");
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).queryByRole("button", { name: "❤️" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Reply" })).toBeNull();
    expect(within(sheet).getByRole("button", { name: "Copy the text" })).toBeTruthy();
  });

  test("a keyboard reaches the same sheet", async () => {
    await chat();
    fireEvent.click(screen.getByRole("button", { name: "What to do with what Scout wrote" }));
    expect(screen.getByRole("dialog", { name: "What Scout wrote" })).toBeTruthy();
  });

  test("a reply the owner sent shows what it answered", async () => {
    const phone = new FakePhone();
    phone.receive({ t: "chats", bots: [line], first: true });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
    await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
    const ask = phone.asked.find((one) => one.t === "history");
    const req = ask?.t === "history" ? ask.req : 0;
    const you: PhoneItem = {
      kind: "you",
      id: "itm_y",
      at: 3,
      text: "Yes",
      cut: false,
      replyTo: { itemId: "itm_r", text: "Shall I post it?" },
    };
    act(() =>
      phone.receive({ t: "history", req, botId: "bot_1", items: [you], more: false, done: true }),
    );
    expect(screen.getByText("Shall I post it?")).toBeTruthy();
  });
});

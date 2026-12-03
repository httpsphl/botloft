import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneDocument, PhoneItem } from "../lib/protocol.gen";
import { documentBody } from "./DocumentReply";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line: ChatLine = {
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "idle",
  lastReplyAt: 100,
  last: { kind: "card", text: "Launch plan", tool: "show_document", at: 100 },
};

const plan: PhoneDocument = { kind: "plan", title: "Launch plan", summary: "Three steps." };

/** Scout's conversation open on the phone, with `items`. */
async function open(items: PhoneItem[]) {
  const phone = new FakePhone();
  phone.receive({ t: "chats", bots: [line], first: true });
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scout/ }));
  await waitFor(() => expect(phone.asked.some((ask) => ask.t === "history")).toBe(true));
  const ask = phone.asked.find((one) => one.t === "history");
  const req = ask?.t === "history" ? ask.req : 0;
  act(() => phone.receive({ t: "history", req, botId: "bot_1", items, more: false, done: true }));
}

describe("a document on the phone", () => {
  test("says so on its conversation line", () => {
    const phone = new FakePhone();
    phone.receive({ t: "chats", bots: [line], first: true });
    render(<PhoneApp api={phone} />);
    fireEvent.click(screen.getByRole("tab", { name: /Chats/ }));
    expect(screen.getByRole("button", { name: /Scout/ }).textContent).toContain(
      "Document: Launch plan",
    );
  });

  test("shows as a card that opens its body below", async () => {
    await open([
      {
        kind: "reply",
        id: "cht_1",
        at: 2,
        text: "**Launch plan**\n\n_Three steps._\n\n1. **Photos** ✓\n2. **Texts**",
        cut: false,
        document: plan,
      },
    ]);
    const card = await screen.findByRole("region", { name: "Launch plan" });
    expect(within(card).getByText("Plan")).toBeTruthy();
    expect(within(card).getByText("Three steps.")).toBeTruthy();
    expect(within(card).queryByText("Photos")).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Read the document" }));
    expect(within(card).getByText("Photos")).toBeTruthy();
    // The title and summary show once, on the card.
    expect(within(card).getAllByText("Three steps.")).toHaveLength(1);
    fireEvent.click(within(card).getByRole("button", { name: "Close the document" }));
    expect(within(card).queryByText("Photos")).toBeNull();
  });

  test("its body leaves out the title and summary the card shows", () => {
    expect(documentBody("**Launch plan**\n\n_Three steps._\n\n### Steps", plan)).toBe("### Steps");
    expect(documentBody("**Launch plan**\n\n_Three steps._", plan)).toBe("");
    // Text that does not start that way is shown whole.
    expect(documentBody("Something else", plan)).toBe("Something else");
  });
});

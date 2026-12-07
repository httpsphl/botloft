// Conversations by subject on the phone (spec 40.7, 28.12): under the
// agent's name, the open conversation; a tap lists them, to go to another,
// start one, or name or archive the open one.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine } from "../lib/protocol.gen";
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
  await waitFor(() => expect(phone.getState().convos?.loaded).toBe(true));
  return phone;
}

const picker = (now: string) =>
  screen.getByRole("button", { name: `Conversations with Scout, now in ${now}` });

/** The last `watch` the page sent. */
function watched(phone: FakePhone) {
  return phone.asked.filter((one) => one.t === "watch").at(-1);
}

describe("the conversations of the open agent", () => {
  test("lists them and goes to another one", async () => {
    const phone = await chat((fake) => {
      fake.convos.of.bot_1 = [
        { id: "cnv_1", botId: "bot_1", main: true, state: "idle", lastActivity: 5 },
        {
          id: "cnv_x",
          botId: "bot_1",
          main: false,
          title: "Taxes",
          state: "idle",
          lastActivity: 9,
        },
      ];
    });
    fireEvent.click(picker("Main"));
    const sheet = screen.getByRole("dialog", { name: "Conversations with Scout" });
    const rows = within(sheet).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("span")?.textContent)).toEqual(["Main", "Taxes"]);
    expect(within(sheet).getByRole("button", { name: /Main/ }).getAttribute("aria-current")).toBe(
      "true",
    );
    // The main one is neither renamed nor archived.
    expect(within(sheet).queryByRole("button", { name: "Rename…" })).toBeNull();

    fireEvent.click(within(sheet).getByRole("button", { name: /Taxes/ }));
    await waitFor(() => expect(phone.getState().convo?.conversationId).toBe("cnv_x"));
    expect(watched(phone)).toEqual({ t: "watch", botId: "bot_1", conversationId: "cnv_x" });
    expect(picker("Taxes")).toBeTruthy();
  });

  test("starts one, names it and archives it, back to the main one", async () => {
    const phone = await chat();
    fireEvent.click(picker("Main"));
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    await waitFor(() => expect(phone.getState().convo?.conversationId).toBe("cnv_fake1"));
    expect(phone.calls).toContainEqual({ method: "newConversation", args: ["bot_1"] });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(picker("New conversation"));
    fireEvent.click(screen.getByRole("button", { name: "Rename…" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "  Trip  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(phone.calls).toContainEqual({
        method: "renameConversation",
        args: ["cnv_fake1", "Trip"],
      }),
    );
    // Back on the list, with the new name.
    const sheet = await screen.findByRole("dialog", { name: "Conversations with Scout" });
    expect(within(sheet).getByRole("button", { name: /Trip/ })).toBeTruthy();

    fireEvent.click(within(sheet).getByRole("button", { name: "Archive…" }));
    const ask = screen.getByRole("dialog", { name: "Archive Trip?" });
    expect(within(ask).getByText(/Archived conversations on your computer/)).toBeTruthy();
    fireEvent.click(within(ask).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(phone.getState().convo?.conversationId).toBe("cnv_1"));
    expect(phone.calls).toContainEqual({ method: "archiveConversation", args: ["cnv_fake1"] });
    expect(phone.getState().convos?.list.map((one) => one.id)).toEqual(["cnv_1"]);
    expect(watched(phone)).toEqual({ t: "watch", botId: "bot_1" });
  });

  test("says so when a new one cannot start", async () => {
    const phone = await chat((fake) => {
      fake.convos.answer = { ok: false, reason: "limit" };
    });
    fireEvent.click(picker("Main"));
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not start a new conversation",
    );
    expect(phone.getState().convo?.conversationId).toBe("cnv_1");
  });
});

describe("only the agent's name, with nothing to choose", () => {
  test("for an agent that has only its main one", async () => {
    await chat((fake) => fake.convos.single.add("bot_1"));
    expect(screen.getByRole("heading", { level: 1, name: "Scout" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Conversations with/ })).toBeNull();
  });

  test("for a computer that does not list them", async () => {
    await chat((fake) =>
      fake.set({
        computerApp: {
          version: "0.24.0",
          caps: PAGE_CAPS.filter((cap) => cap !== "conversations"),
        },
      }),
    );
    expect(screen.queryByRole("button", { name: /Conversations with/ })).toBeNull();
  });

  test("a conversation the computer sends later joins the list", async () => {
    const phone = await chat((fake) => fake.convos.single.add("bot_1"));
    act(() =>
      phone.receive({
        t: "conversation",
        conversation: {
          id: "cnv_y",
          botId: "bot_1",
          main: false,
          title: "Later",
          state: "idle",
          lastActivity: 50,
        },
      }),
    );
    fireEvent.click(picker("Main"));
    expect(screen.getByRole("button", { name: /Later/ })).toBeTruthy();
  });
});

// What an agent does in a turn, on the phone (spec 28.12): a tool call's
// line says how it went and opens to what it used, a stopped turn and the
// list of steps show, and Stop asks the computer to stop the agent.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneItem, TodoItem } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const line: ChatLine = {
  botId: "bot_1",
  name: "Scout",
  color: "#aabbcc",
  crew: "Ops",
  state: "busy",
  lastReplyAt: 100,
  last: { kind: "reply", text: "On it", tool: null, at: 100 },
};

const steps: TodoItem[] = [
  { id: "1", subject: "Read the brief", activeForm: null, state: "completed" },
  { id: "2", subject: "Write the post", activeForm: "Writing the post", state: "in_progress" },
];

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

const edit: PhoneItem = {
  kind: "tool",
  id: "itm_edit",
  at: 1,
  summary: "src/post.md",
  name: "Edit",
  status: "done",
  file: "src/post.md",
  lines: { added: 1, removed: 1 },
};
const command: PhoneItem = {
  kind: "tool",
  id: "itm_bash",
  at: 2,
  summary: "ls -la",
  name: "Bash",
  status: "failed",
};

describe("a tool call on the phone", () => {
  test("its line says how it went, and a tap brings what it used", async () => {
    const phone = await chat([edit, command], (fake) => {
      fake.toolDetails.itm_edit = {
        explanation: "Fixing the title",
        input: JSON.stringify({
          file_path: "src/post.md",
          old_string: "Helo",
          new_string: "Hello",
        }),
        output: "The file was updated.",
        cut: false,
      };
      fake.toolDetails.itm_bash = {
        explanation: null,
        input: '{"command":"ls -la"}',
        output: null,
        cut: true,
      };
    });
    const editLine = screen.getByRole("button", { name: /Edit.*src\/post\.md/ });
    expect(within(editLine).getByRole("img", { name: /1 line added/i })).toBeTruthy();
    expect(screen.getByLabelText("Failed")).toBeTruthy();

    fireEvent.click(editLine);
    const sheet = await screen.findByRole("dialog", { name: /Edit/ });
    expect(await within(sheet).findByText("Fixing the title")).toBeTruthy();
    expect(within(sheet).getByText("Helo")).toBeTruthy();
    expect(within(sheet).getByText("Hello")).toBeTruthy();
    expect(within(sheet).getByText("The file was updated.")).toBeTruthy();
    expect(phone.calls).toContainEqual({ method: "toolDetail", args: ["itm_edit"] });
  });

  test("a cut detail says so, and one that does not come can be asked again", async () => {
    const phone = await chat([command], (fake) => {
      fake.sendable = false;
    });
    fireEvent.click(screen.getByRole("button", { name: /ls -la/ }));
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText(/Could not bring it/)).toBeTruthy();

    phone.sendable = true;
    phone.toolDetails.itm_bash = { explanation: null, input: "{}", output: null, cut: true };
    fireEvent.click(within(sheet).getByRole("button", { name: "Try again" }));
    expect(await within(sheet).findByText(/Cut to fit the phone/)).toBeTruthy();
    expect(within(sheet).getByText("Nothing came back yet.")).toBeTruthy();
  });

  test("a computer that cannot send the detail leaves the line as it is", async () => {
    await chat([edit], (fake) => {
      fake.set({ computerApp: { version: "0.24.0", caps: ["files"] } });
    });
    expect(screen.queryByRole("button", { name: /src\/post\.md/ })).toBeNull();
    expect(screen.getByText("src/post.md")).toBeTruthy();
  });

  test("a line from an older computer is the plain one it was", async () => {
    await chat([{ kind: "tool", id: "itm_old", at: 1, summary: "chart.png" }]);
    expect(screen.getByText("Used: chart.png")).toBeTruthy();
  });
});

describe("the end of a turn and the list of steps", () => {
  test("a stopped turn says so, and one that changed the list unfolds to it", async () => {
    await chat([
      { kind: "turn", id: "itm_t1", at: 1, durationMs: 4200, stopped: true, quiet: false },
      {
        kind: "turn",
        id: "itm_t2",
        at: 2,
        durationMs: 61_000,
        stopped: false,
        quiet: false,
        todos: steps,
      },
    ]);
    expect(screen.getByText(/Stopped by you after/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /1 of 2 tasks done/ }));
    expect(screen.getByText("Write the post")).toBeTruthy();
  });

  test("the list shows over the box while the agent works, folded to its step", async () => {
    const phone = await chat([]);
    act(() => phone.receive({ t: "state", botId: "bot_1", state: "busy" }));
    act(() => phone.receive({ t: "todos", botId: "bot_1", todos: steps }));
    const card = screen.getByRole("region", { name: /What Scout is working on/ });
    expect(within(card).getByText("Writing the post")).toBeTruthy();
    expect(within(card).getByText("1 of 2 done")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { expanded: false }));
    expect(within(card).getByText("Read the brief")).toBeTruthy();

    // Another agent's list is not this one's.
    act(() => phone.receive({ t: "todos", botId: "bot_2", todos: [] }));
    expect(within(card).getByText("Read the brief")).toBeTruthy();
    act(() => phone.receive({ t: "state", botId: "bot_1", state: "idle" }));
    expect(screen.queryByRole("region", { name: /What Scout is working on/ })).toBeNull();
  });
});

describe("Stop", () => {
  test("stops the agent while it works, and says why when it could not", async () => {
    const phone = await chat([]);
    act(() => phone.receive({ t: "state", botId: "bot_1", state: "busy" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop what Scout is doing" }));
    await waitFor(() =>
      expect(phone.calls).toContainEqual({ method: "stopAgent", args: ["bot_1"] }),
    );
    expect(screen.queryByRole("alert")).toBeNull();

    phone.stopAnswer = { ok: false, reason: "not_found" };
    fireEvent.click(screen.getByRole("button", { name: "Stop what Scout is doing" }));
    expect(await screen.findByText("This agent is not there any more.")).toBeTruthy();

    act(() => phone.receive({ t: "state", botId: "bot_1", state: "idle" }));
    expect(screen.queryByRole("button", { name: /Stop what/ })).toBeNull();
  });

  test("is not there for a computer that cannot stop from the phone", async () => {
    const phone = await chat([], (fake) => {
      fake.set({
        computerApp: { version: "0.24.0", caps: PAGE_CAPS.filter((cap) => cap !== "stop") },
      });
    });
    act(() => phone.receive({ t: "state", botId: "bot_1", state: "busy" }));
    expect(screen.queryByRole("button", { name: /Stop what/ })).toBeNull();
  });
});

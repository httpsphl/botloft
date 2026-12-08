import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ApprovalCard, FromPhone } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { FakeLock } from "./fakeLock";
import { Handshake, type HelloPart, noHello, PAGE_CAPS } from "./hello";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const approval = (change: Partial<ApprovalCard> = {}): ApprovalCard => ({
  approvalId: "apr_1",
  bot: { id: "bot_scout", name: "Scout", color: "#aabbcc" },
  crew: "Ops",
  createdAt: Date.now(),
  toolName: "Bash",
  summary: "git status",
  explanation: "Shows what changed",
  text: "git status --short",
  cut: false,
  atComputer: false,
  ...change,
});

const atComputer = approval({
  approvalId: "apr_pc",
  toolName: "mcp__github__create_issue",
  summary: "Open an issue",
  atComputer: true,
  withPin: true,
});

/** A phone whose computer says its powers are on, or off. */
function phoneWith(powers: boolean, ...cards: ApprovalCard[]): FakePhone {
  const phone = new FakePhone();
  phone.set({ computerApp: { version: "0.26.0", caps: [...PAGE_CAPS], powers } });
  for (const card of cards) {
    phone.add(card);
  }
  return phone;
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

describe("what a phone with its PIN on may do more", () => {
  test("allows what waits for the computer, after the PIN again when it is old", async () => {
    const phone = phoneWith(true, atComputer);
    const lock = lockWith(true, false);
    render(<PhoneApp api={phone} lock={lock} />);
    expect(screen.queryByText(/needs you at the computer/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    const sheet = await screen.findByRole("dialog", { name: "Your PIN, to go on" });
    const field = within(sheet).getByLabelText("PIN");
    fireEvent.change(field, { target: { value: "000000" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Go on" }));
    expect(await within(sheet).findByText("Wrong PIN. 9 tries left.")).toBeTruthy();
    expect(phone.calls).toEqual([]);

    fireEvent.change(field, { target: { value: "123456" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Go on" }));
    await waitFor(() =>
      expect(phone.calls).toEqual([{ method: "answerApproval", args: ["apr_pc", true, ""] }]),
    );
    expect(screen.queryByRole("dialog", { name: "Your PIN, to go on" })).toBeNull();
  });

  test("giving up on the PIN sends nothing", async () => {
    const phone = phoneWith(true, atComputer);
    render(<PhoneApp api={phone} lock={lockWith(true, false)} />);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    const sheet = await screen.findByRole("dialog", { name: "Your PIN, to go on" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(phone.calls).toEqual([]);
  });

  test("allows for good, or only for the agent's turn", async () => {
    const phone = phoneWith(
      true,
      approval({ always: { toolName: "Bash", kind: "command", value: "git status" } }),
      approval({
        approvalId: "apr_app",
        toolName: "mcp__botloft__desktop_use",
        summary: "Use Notes",
        atComputer: true,
        withPin: true,
        once: true,
      }),
    );
    render(<PhoneApp api={phone} lock={lockWith(true)} />);
    fireEvent.click(screen.getByRole("button", { name: "Always allow this command" }));
    fireEvent.click(screen.getByRole("button", { name: "Only this time" }));
    await waitFor(() => expect(phone.calls.length).toBe(2));
    expect(phone.calls).toEqual([
      { method: "answerApproval", args: ["apr_1", true, "", { always: true }] },
      { method: "answerApproval", args: ["apr_app", true, "", { once: true }] },
    ]);
  });

  test("without the powers, only deny, and a word on how to get them", () => {
    const always = { always: { toolName: "Bash", kind: "command" as const, value: "ls" } };
    const phone = phoneWith(false, atComputer, approval(always));
    const { unmount } = render(<PhoneApp api={phone} lock={lockWith(false)} />);
    const [computer] = screen.getAllByRole("button", { name: "Allow" });
    expect((computer as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/needs you at the computer/)).toBeTruthy();
    expect(screen.getAllByText(/With a PIN on this phone/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Always allow this command" })).toBeNull();
    unmount();

    // The PIN is on here, but the computer turned the powers off.
    render(<PhoneApp api={phone} lock={lockWith(true)} />);
    return waitFor(() =>
      expect(screen.getAllByText(/Your computer is set so this phone cannot/)).toHaveLength(2),
    );
  });

  test("the handshake says the page knows the powers, and hears whether they are on", async () => {
    let part: HelloPart = noHello;
    const sent: FromPhone[] = [];
    const hello = new Handshake(
      () => part,
      (change) => {
        part = { ...part, ...change };
      },
      async (message) => {
        sent.push(message);
        return true;
      },
      async () => true,
    );
    await hello.say(false);
    expect(sent[0]).toMatchObject({ t: "hello", pin: true });
    expect(sent[0]?.t === "hello" && sent[0].caps.includes("powers")).toBe(true);
    hello.handle({ t: "hello", version: "0.26.0", caps: ["powers"], powers: true });
    expect(part.computerApp).toEqual({ version: "0.26.0", caps: ["powers"], powers: true });
    hello.handle({ t: "hello", version: "0.26.0", caps: ["powers"] });
    expect(part.computerApp).toEqual({ version: "0.26.0", caps: ["powers"] });
  });
});

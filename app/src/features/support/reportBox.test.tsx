import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { failFakeSupport, fakeSupportSent } from "../../lib/fakeSupport";
import { RpcErrorCode, type SupportKind } from "../../lib/protocol.gen";
import { ClientErrorCode, RpcError } from "../../lib/rpc";
import { ReportBox } from "./ReportBox";
import { reportSender, type SendReport } from "./send";

const DETAILS = "Botloft 0.27.0\nSystem: Windows\nProblems: none recorded";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

let fake: FakeBotloft;
beforeEach(() => {
  fake = new FakeBotloft();
});

function box(kind: SupportKind, send?: SendReport) {
  const sender = send ?? reportSender(fake, kind);
  return render(<ReportBox kind={kind} details={DETAILS} send={sender} />);
}

const note = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const write = (text: string) => fireEvent.change(note(), { target: { value: text } });
const sendButton = () =>
  screen.getByRole("button", { name: /^Send|^Sending/ }) as HTMLButtonElement;

describe("the report box", () => {
  test("a problem goes with its note and the details, shown in full before", async () => {
    box("problem");
    // The whole text is on screen, selectable, under a fold.
    const shown = screen.getByText("What goes along").closest("details");
    expect(shown?.open).toBe(false);
    expect(shown?.textContent).toContain("System: Windows");
    expect(screen.getByText(/account's e-mail goes along/)).toBeDefined();
    expect(screen.getByText(/Botloft adds no conversation, file or key/)).toBeDefined();
    write("  I opened the files panel  ");
    fireEvent.click(sendButton());
    expect(await screen.findByText(/Sent\. If there is an answer/)).toBeDefined();
    expect(fakeSupportSent(fake)).toEqual([
      { kind: "problem", text: "I opened the files panel", details: DETAILS },
    ]);
    // The form is gone, and the keyboard is on the line that says so.
    expect(screen.queryByRole("textbox")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("status")));
  });

  test("a problem may go with no note at all", async () => {
    box("problem");
    expect(sendButton().disabled).toBe(false);
    fireEvent.click(sendButton());
    await screen.findByText(/^Sent\./);
    expect(fakeSupportSent(fake)[0]).toMatchObject({ kind: "problem", text: "", details: DETAILS });
  });

  test("a message needs its text", async () => {
    box("message");
    expect(screen.getByLabelText("Your message")).toBe(note());
    expect(sendButton().disabled).toBe(true);
    write("   ");
    expect(sendButton().disabled).toBe(true);
    write("How do I move an agent?");
    expect(sendButton().disabled).toBe(false);
    fireEvent.click(sendButton());
    await screen.findByText(/^Sent\./);
    expect(fakeSupportSent(fake)).toEqual([
      { kind: "message", text: "How do I move an agent?", details: DETAILS },
    ]);
  });

  test("a message with technical details unchecked sends none, and shows none", async () => {
    box("message");
    const check = screen.getByRole("checkbox", {
      name: "Include technical details",
    }) as HTMLInputElement;
    expect(check.checked).toBe(true);
    fireEvent.click(check);
    expect(screen.queryByText("What goes along")).toBeNull();
    expect(screen.getByText(/Only your message and your language go/)).toBeDefined();
    write("Just a question");
    fireEvent.click(sendButton());
    await screen.findByText(/^Sent\./);
    expect(fakeSupportSent(fake)).toEqual([
      { kind: "message", text: "Just a question", details: "" },
    ]);
  });

  test("a problem has no technical-details checkbox", () => {
    box("problem");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  test("the note stops at 4000 characters", () => {
    box("message");
    write("x".repeat(4001));
    expect(sendButton().disabled).toBe(true);
    write("x".repeat(4000));
    expect(sendButton().disabled).toBe(false);
  });

  test.each([
    ["offline", /Could not reach your account's server/],
    ["rate_limited", /Too many sends in a short time/],
    ["mail_failed", /could not pass your message on/],
    ["no_support", /Sending to support is not available in this Botloft/],
    ["not_signed_in", /Sign in to your Botloft account/],
    ["signed_out", /signed out of this computer/],
    ["no_server", /not linked to an account/],
    ["cloud_error", /Sending is not available right now/],
    ["email_unverified", /It could not be sent/],
  ])("a failure with reason %s says so in plain words", async (reason, sentence) => {
    failFakeSupport(fake, reason);
    box("problem");
    write("it broke");
    fireEvent.click(sendButton());
    const status = await screen.findByRole("status");
    await waitFor(() => expect(status.textContent).toMatch(sentence));
    // The text is still there, and nothing was marked as sent.
    expect(note().value).toBe("it broke");
    expect(screen.queryByText(/^Sent\./)).toBeNull();
  });

  test("a lost connection to Botloft and an unknown failure have their own sentences", async () => {
    const lost = new RpcError(ClientErrorCode.connectionLost, "lost the connection");
    const odd = new Error("boom");
    const outcomes = [lost, odd];
    const send = vi.fn<SendReport>(async () => {
      throw outcomes.shift();
    });
    box("problem", send);
    fireEvent.click(sendButton());
    await screen.findByText(/Could not connect to Botloft to send this/);
    fireEvent.click(sendButton());
    await screen.findByText(/It could not be sent/);
    expect(send).toHaveBeenCalledTimes(2);
  });

  test("Send tries again after a failure, with the same text", async () => {
    failFakeSupport(fake, "offline");
    box("message");
    write("hello");
    fireEvent.click(sendButton());
    await screen.findByText(/Could not reach your account.s server/);
    failFakeSupport(fake, null);
    fireEvent.click(sendButton());
    await screen.findByText(/^Sent\./);
    expect(screen.queryByText(/Could not reach your account.s server/)).toBeNull();
    expect(fakeSupportSent(fake)).toEqual([{ kind: "message", text: "hello", details: DETAILS }]);
  });

  test("while it sends the button waits, and a second press sends nothing", async () => {
    let finish = () => {};
    const send = vi.fn<SendReport>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    box("problem", send);
    fireEvent.click(sendButton());
    expect(sendButton().textContent).toBe("Sending…");
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(sendButton());
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(screen.getByRole("status").textContent).toMatch(/^Sent\./);
  });

  test("once sent, the fields go and the answer is announced in one status", async () => {
    const onSent = vi.fn();
    render(
      <ReportBox
        kind="problem"
        details={DETAILS}
        send={reportSender(fake, "problem")}
        onSent={onSent}
      />,
    );
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    fireEvent.click(sendButton());
    await waitFor(() => expect(status.textContent).toMatch(/arrives in your account's e-mail/));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  test("Copy puts the note and the details on the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    box("problem");
    write("my note");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await screen.findByRole("button", { name: "Copied" });
    expect(writeText).toHaveBeenCalledWith(`my note\n\n${DETAILS}`);
    // Nothing was sent by copying.
    expect(fakeSupportSent(fake)).toEqual([]);
  });

  test("Copy with no clipboard opens the text for the owner to select", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) },
      configurable: true,
    });
    box("problem");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await screen.findByText(/Could not copy/);
    expect(screen.getByText("What goes along").closest("details")?.open).toBe(true);
  });

  test("Copy with no clipboard and no technical text points at the message itself", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) },
      configurable: true,
    });
    box("message");
    fireEvent.click(screen.getByRole("checkbox", { name: "Include technical details" }));
    write("Hello");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(
      await screen.findByText("Could not copy. Select your message and copy it yourself."),
    ).toBeDefined();
    expect(screen.queryByText(/What goes along/)).toBeNull();
  });

  test("works in another language", async () => {
    const { setLocaleChoice } = await import("../../i18n");
    setLocaleChoice("pt-BR");
    try {
      box("message");
      expect(screen.getByLabelText("Sua mensagem")).toBeDefined();
      expect(screen.getByRole("button", { name: "Copiar" })).toBeDefined();
      expect(screen.getByRole("checkbox", { name: "Incluir dados técnicos" })).toBeDefined();
      expect(screen.getByText("O que vai junto")).toBeDefined();
    } finally {
      setLocaleChoice("system");
    }
  });
});

describe("the fake's cloud.support", () => {
  test("refuses an empty report and a text that is too long, as the daemon does", async () => {
    await expect(
      fake.call("cloud.support", { kind: "problem", text: "", details: "" }),
    ).rejects.toMatchObject({ code: RpcErrorCode.validation, reason: "bad_report" });
    await expect(
      fake.call("cloud.support", { kind: "message", text: "x".repeat(4001), details: "" }),
    ).rejects.toMatchObject({ reason: "too_big" });
    expect(fakeSupportSent(fake)).toEqual([]);
  });
});

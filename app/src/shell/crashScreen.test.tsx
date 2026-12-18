import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Client } from "../lib/client";
import { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";
import { failFakeSupport, fakeSupportSent } from "../lib/fakeSupport";
import { page } from "../ui/crash";
import { CrashScreen } from "./CrashScreen";
import { prefs, resetPrefs } from "./prefs";

afterEach(() => {
  cleanup();
  resetPrefs();
  vi.restoreAllMocks();
});

describe("the screen of a window that broke", () => {
  test("draws with no provider, folds the error away and reloads", () => {
    const reload = vi.spyOn(page, "reload").mockImplementation(() => {});
    render(<CrashScreen error={new TypeError("x is undefined")} host={new FakeHost()} />);
    expect(
      screen.getByRole("heading", { name: "Botloft could not show this window" }),
    ).toBeDefined();
    expect(screen.getByText(/does not stop what your agents are doing/)).toBeDefined();
    const details = screen.getByText("Details").closest("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("TypeError: x is undefined");
    // Without a way to draw it again, Reload is the only one, and has the keyboard.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    const button = screen.getByRole("button", { name: "Reload" });
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("tries again first when it can, which keeps what was typed", () => {
    const retry = vi.fn();
    render(<CrashScreen error="gone" host={new FakeHost()} retry={retry} />);
    const again = screen.getByRole("button", { name: "Try again" });
    expect(document.activeElement).toBe(again);
    expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
    fireEvent.click(again);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test("leaves the keyboard where it is when something else has it", () => {
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    render(<CrashScreen error="gone" retry={() => {}} />);
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  test("its own bar still moves and closes the window, and the agents keep working", async () => {
    const host = new FakeHost();
    const { container } = render(<CrashScreen error="gone" host={host} />);
    expect(container.querySelector("header[data-tauri-drag-region]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(host.closed).toBe(true));
    expect(host.stops).toBe(0);
  });

  test("closing stops the agents first when the owner chose so", async () => {
    prefs.whenClosed.set("stop");
    const host = new FakeHost();
    render(<CrashScreen error="gone" host={host} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(host.closed).toBe(true));
    expect(host.stops).toBe(1);
  });

  test("without a host it has no window buttons, and still reloads", () => {
    render(<CrashScreen error={new Error("no host")} />);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
  });
});

describe("sending a report from the screen of a window that broke", () => {
  const withService = () => {
    const fake = new FakeBotloft();
    return { fake, connect: () => fake as Client };
  };
  const button = () => screen.queryByRole("button", { name: "Send report" });

  test("says in English, before the error, that the text is technical", () => {
    render(<CrashScreen error={new TypeError("x is undefined")} host={new FakeHost()} />);
    const details = screen.getByText("Details").closest("details");
    expect(details?.textContent).toContain("Technical text, in English, for whoever fixes it.");
    expect(details?.textContent).toContain("TypeError: x is undefined");
  });

  test("has the button only with a host and a way to connect", () => {
    const { connect } = withService();
    const { unmount } = render(<CrashScreen error="gone" host={new FakeHost()} />);
    expect(button()).toBeNull();
    unmount();
    const second = render(<CrashScreen error="gone" connect={connect} />);
    expect(button()).toBeNull();
    second.unmount();
    render(<CrashScreen error="gone" host={new FakeHost()} connect={connect} />);
    expect(button()).not.toBeNull();
  });

  test("opens the box right there, shows what goes, and sends over its own connection", async () => {
    const { fake, connect } = withService();
    const close = vi.spyOn(fake, "close");
    render(<CrashScreen error="gone" host={new FakeHost()} connect={connect} retry={() => {}} />);
    fireEvent.click(button() as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button()).toBeNull();
    const note = screen.getByLabelText(/What were you doing/) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(note);
    // Without the app's store there is no page nor Claude Code version, but the versions are there.
    expect(screen.getByText("What goes along").closest("details")?.textContent).toContain(
      "Botloft ",
    );
    // The other buttons are still there.
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
    fireEvent.change(note, { target: { value: "It broke on opening" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Sent\. If there is an answer/)).toBeDefined();
    expect(fakeSupportSent(fake).map((each) => each.text)).toEqual(["It broke on opening"]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("the box is outside the alert, and its intro goes once the report is sent", async () => {
    const { connect } = withService();
    render(<CrashScreen error="gone" host={new FakeHost()} connect={connect} />);
    fireEvent.click(button() as HTMLElement);
    const note = screen.getByLabelText(/What were you doing/) as HTMLTextAreaElement;
    // Inside an alert, a screen reader would read the whole alert again at each key.
    expect(note.closest("[role=alert]")).toBeNull();
    expect(document.activeElement).toBe(note);
    expect(screen.getByText(/Nothing is sent until you click Send/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Sent\. If there is an answer/)).toBeDefined();
    expect(screen.queryByText(/Nothing is sent until you click Send/)).toBeNull();
  });

  test("a failure keeps the text, and Send tries again over a new connection", async () => {
    const { fake, connect } = withService();
    failFakeSupport(fake, "rate_limited");
    render(<CrashScreen error="gone" host={new FakeHost()} connect={connect} />);
    fireEvent.click(button() as HTMLElement);
    const note = screen.getByLabelText(/What were you doing/) as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "Keep this" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Too many sends in a short time/)).toBeDefined();
    expect(note.value).toBe("Keep this");
    failFakeSupport(fake, null);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Sent\. If there is an answer/)).toBeDefined();
    expect(fakeSupportSent(fake)).toHaveLength(1);
  });

  test("closing still follows the owner's choice with the box open", async () => {
    prefs.whenClosed.set("stop");
    const { connect } = withService();
    const host = new FakeHost();
    render(<CrashScreen error="gone" host={host} connect={connect} />);
    fireEvent.click(button() as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(host.closed).toBe(true));
    expect(host.stops).toBe(1);
  });
});

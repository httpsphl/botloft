import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeHost } from "../lib/fakeHost";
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

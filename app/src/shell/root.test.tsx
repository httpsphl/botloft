import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Client } from "../lib/client";
import { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";
import { expectCrash } from "../test/crashes";
import { failedToStart, Root } from "./root";

/** Whether the title bar breaks while drawn; it redraws when this changes. */
const breakage = vi.hoisted(() => {
  let on = false;
  const listeners = new Set<() => void>();
  return {
    get: () => on,
    set(next: boolean) {
      on = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});

// The title bar sits outside every boundary but the root's.
vi.mock("./TitleBar", async (importOriginal) => {
  const real = await importOriginal<typeof import("./TitleBar")>();
  const { useSyncExternalStore } = await import("react");
  return {
    ...real,
    TitleBar: (props: Parameters<typeof real.TitleBar>[0]) => {
      if (useSyncExternalStore(breakage.subscribe, breakage.get)) {
        throw new TypeError("the title bar broke");
      }
      return <real.TitleBar {...props} />;
    },
  };
});

beforeEach(() => {
  localStorage.clear();
  breakage.set(false);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const heading = () => screen.queryByRole("heading", { name: "Botloft could not show this window" });

describe("the root of the window (main.tsx)", () => {
  test("a window that broke shows the last resort, and Try again brings it back on one connection", async () => {
    expectCrash();
    const clients: FakeBotloft[] = [];
    const connect = () => {
      const fake = new FakeBotloft();
      fake.addCrew("Ops");
      clients.push(fake);
      return fake as Client;
    };
    render(<Root host={new FakeHost()} connect={connect} />);
    await screen.findByRole("navigation", { name: "Places" });

    act(() => breakage.set(true));
    expect(heading()).not.toBeNull();
    // The app let go of what it opened: nothing is left connected.
    expect(clients.every((client) => client.closed)).toBe(true);
    // The keyboard lands on the way back.
    const again = screen.getByRole("button", { name: "Try again" });
    expect(document.activeElement).toBe(again);
    expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();

    breakage.set(false);
    fireEvent.click(again);
    await screen.findByRole("navigation", { name: "Places" });
    expect(heading()).toBeNull();
    expect(clients.filter((client) => !client.closed)).toHaveLength(1);
  });

  test("an app that could not start shows the same screen, with no way but Reload", () => {
    expectCrash();
    const container = document.body.appendChild(document.createElement("div"));
    let root: ReturnType<typeof failedToStart> | undefined;
    act(() => {
      root = failedToStart(container, new Error("Botloft runs inside its desktop app"));
    });
    expect(heading()).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
    act(() => root?.unmount());
    container.remove();
  });
});

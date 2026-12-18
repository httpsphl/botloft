import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { checkCrashes, crashesSoFar, expectCrash } from "../test/crashes";
import { CRASH_PREFIX, onCrash } from "./crash";
import { ErrorBoundary } from "./ErrorBoundary";
import { clearProblems, problems } from "./problems";

afterEach(cleanup);

/** Breaks while drawn whenever `broken.now` is on; counts its mounts. */
const broken = { now: true, mounts: 0 };

function Thrower({ label = "drawn" }: { label?: string }) {
  const [mount] = useState(() => ++broken.mounts);
  if (broken.now) {
    throw new TypeError("cannot read the item");
  }
  return <p>{`${label} ${mount}`}</p>;
}

const fallback = ({ error, retry }: { error: unknown; retry(): void }) => (
  <div>
    <p>{`fallback: ${(error as Error).message}`}</p>
    <button type="button" onClick={retry}>
      again
    </button>
  </div>
);

describe("ErrorBoundary", () => {
  test("draws its children as they are, with no element of its own", () => {
    broken.now = false;
    const { container } = render(
      <ErrorBoundary layer="window" fallback={fallback}>
        <span>one</span>
        <span>two</span>
      </ErrorBoundary>,
    );
    expect(container.innerHTML).toBe("<span>one</span><span>two</span>");
  });

  test("catches a part that breaks, shows the fallback and reports it once", () => {
    expectCrash();
    broken.now = true;
    const heard = vi.fn();
    const off = onCrash(heard);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <p>beside</p>
        <ErrorBoundary layer="window" fallback={fallback}>
          <Thrower />
        </ErrorBoundary>
      </div>,
    );
    off();
    quiet.mockRestore();
    expect(screen.getByText("beside")).toBeDefined();
    expect(screen.getByText("fallback: cannot read the item")).toBeDefined();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0]?.[0]).toBeInstanceOf(TypeError);
    // Where it happened, and nothing of the props.
    expect(String(heard.mock.calls[0]?.[1])).toContain("Thrower");
  });

  test("a crash is kept on the list of problems with the layer of its boundary", () => {
    expectCrash();
    broken.now = true;
    clearProblems();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary layer="panel" fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    quiet.mockRestore();
    expect(problems()).toHaveLength(1);
    expect(problems()[0]).toMatchObject({
      layer: "panel",
      name: "TypeError",
      message: "cannot read the item",
    });
    expect(problems()[0]?.componentStack.join(" ")).toContain("Thrower");
    clearProblems();
  });

  test("a boundary with no layer tells the console and records nothing", () => {
    expectCrash();
    broken.now = true;
    clearProblems();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary layer={null} fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    expect(quiet.mock.calls.some((call) => call[0] === CRASH_PREFIX)).toBe(true);
    quiet.mockRestore();
    expect(screen.getByText("fallback: cannot read the item")).toBeDefined();
    expect(problems()).toEqual([]);
    expect(sessionStorage.getItem("botloft.problems")).toBeNull();
  });

  test("try again draws the part from scratch", () => {
    expectCrash();
    broken.now = true;
    broken.mounts = 0;
    render(
      <ErrorBoundary layer="window" fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    broken.now = false;
    const before = broken.mounts;
    fireEvent.click(screen.getByRole("button", { name: "again" }));
    expect(screen.getByText(`drawn ${before + 1}`)).toBeDefined();
    expect(screen.queryByText(/^fallback/)).toBeNull();
  });

  test("a new reset key clears it; the same one keeps the fallback", () => {
    expectCrash();
    broken.now = true;
    const { rerender } = render(
      <ErrorBoundary layer="window" resetKey="bot_a" fallback={fallback}>
        <Thrower label="a" />
      </ErrorBoundary>,
    );
    broken.now = false;
    rerender(
      <ErrorBoundary layer="window" resetKey="bot_a" fallback={fallback}>
        <Thrower label="a" />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/^fallback/)).toBeDefined();
    rerender(
      <ErrorBoundary layer="window" resetKey="bot_b" fallback={fallback}>
        <Thrower label="b" />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/^b \d+$/)).toBeDefined();
    expect(screen.queryByText(/^fallback/)).toBeNull();
  });

  test("a reset key that changes while all is well does not draw it again", () => {
    broken.now = false;
    broken.mounts = 0;
    const { rerender } = render(
      <ErrorBoundary layer="window" resetKey={1} fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    rerender(
      <ErrorBoundary layer="window" resetKey={2} fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    expect(screen.getByText("drawn 1")).toBeDefined();
  });
});

describe("the tests' crash check (src/test/crashes.ts)", () => {
  test("fails a test whose screen broke unasked", () => {
    broken.now = true;
    // React's own log of the caught error says nothing here.
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary layer="window" fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    expect(crashesSoFar()).toHaveLength(1);
    // What afterEach runs: here it throws, and leaves nothing for the real one.
    expect(() => checkCrashes()).toThrow(/A part of the screen broke/);
    expect(crashesSoFar()).toHaveLength(0);
    quiet.mockRestore();
  });

  test("lets a test that expects it pass", () => {
    broken.now = true;
    expectCrash();
    render(
      <ErrorBoundary layer="window" fallback={fallback}>
        <Thrower />
      </ErrorBoundary>,
    );
    expect(() => checkCrashes()).not.toThrow();
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { expectCrash } from "../test/crashes";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { DevBreak } from "./DevBreak";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

function part(layer: "screen" | "panel") {
  return render(
    <ErrorBoundary
      layer={layer}
      fallback={({ retry }) => (
        <button type="button" onClick={retry}>
          Try again
        </button>
      )}
    >
      <DevBreak layer={layer} />
      <p>drawn</p>
    </ErrorBoundary>,
  );
}

describe("the dev switch that breaks a part of the preview", () => {
  test("does nothing without ?broken", () => {
    part("screen");
    expect(screen.getByText("drawn")).toBeDefined();
  });

  test("breaks only the part it names, and draws it after Try again", () => {
    expectCrash();
    window.history.replaceState(null, "", "/?broken=panel");
    part("screen");
    expect(screen.getByText("drawn")).toBeDefined();
    cleanup();
    part("panel");
    expect(screen.queryByText("drawn")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("drawn")).toBeDefined();
  });
});

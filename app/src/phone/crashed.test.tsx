import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectCrash } from "../test/crashes";
import { page } from "../ui/crash";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { Crashed } from "./Crashed";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Broken(): never {
  throw new TypeError("the page broke");
}

test("a phone page that broke says so and reloads", () => {
  expectCrash();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const reload = vi.spyOn(page, "reload").mockImplementation(() => {});
  render(
    <ErrorBoundary fallback={() => <Crashed />}>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole("alert").textContent).toContain("Something went wrong");
  // Nothing technical on the phone's screen.
  expect(screen.queryByText(/the page broke/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  expect(reload).toHaveBeenCalledTimes(1);
});

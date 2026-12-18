import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { expectCrash } from "../test/crashes";
import { page } from "../ui/crash";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { clearProblems, problems } from "../ui/problems";
import { Crashed } from "./Crashed";
import { FakeSetupHost } from "./fakeSetupHost";
import { installing } from "./installing";
import { Setup } from "./Setup";

afterEach(() => {
  cleanup();
  installing.set(false);
  vi.restoreAllMocks();
});

function Broken(): never {
  throw new TypeError("the page broke");
}

test("a setup window that broke shows itself, reloads and closes", () => {
  expectCrash();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const reload = vi.spyOn(page, "reload").mockImplementation(() => {});
  const host = new FakeSetupHost();
  clearProblems();
  render(
    <ErrorBoundary layer={null} fallback={() => <Crashed host={host} />}>
      <Broken />
    </ErrorBoundary>,
  );
  // This window can never send a report, so it keeps nothing.
  expect(problems()).toEqual([]);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Something went wrong");
  // It never says the installation stopped: the installer may still run.
  expect(alert.textContent).not.toMatch(/setup stopped|installation stopped/i);
  // The window waits hidden for its first page.
  expect(host.calls).toContain("show");
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  expect(reload).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(host.calls).toContain("close");
});

test("while an installation runs it offers nothing but to wait, then its buttons", () => {
  expectCrash();
  vi.spyOn(console, "error").mockImplementation(() => {});
  installing.set(true);
  render(
    <ErrorBoundary layer={null} fallback={() => <Crashed host={new FakeSetupHost()} />}>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole("alert").textContent).toMatch(/still installing/);
  expect(screen.queryByRole("button")).toBeNull();

  act(() => installing.set(false));
  expect(screen.getByRole("button", { name: "Reload" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Close" })).toBeDefined();
});

test("the setup marks the installation while it runs, until it settles", async () => {
  const host = new FakeSetupHost({ delay: 20 });
  render(<Setup host={host} openAfter={60_000} />);
  fireEvent.click(await screen.findByRole("button", { name: "Install" }));
  expect(installing.get()).toBe(true);
  await screen.findByText("All set.");
  expect(installing.get()).toBe(false);
});

test("a failed installation settles the mark too", async () => {
  const host = new FakeSetupHost({ failure: { code: 2, detail: "installer exited with 2" } });
  render(<Setup host={host} openAfter={60_000} />);
  fireEvent.click(await screen.findByRole("button", { name: "Install" }));
  expect(installing.get()).toBe(true);
  await waitFor(() => expect(installing.get()).toBe(false));
});

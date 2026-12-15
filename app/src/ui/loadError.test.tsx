import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RpcErrorCode } from "../lib/protocol.gen";
import { RpcError } from "../lib/rpc";
import { LoadError } from "./LoadError";

afterEach(cleanup);

describe("LoadError", () => {
  test("says what failed in plain words, keeps the raw text under Details, and tries again", () => {
    const onRetry = vi.fn();
    render(
      <LoadError
        title="Could not load the skills"
        error={new RpcError(RpcErrorCode.internalError, "skills.list: disk full")}
        onRetry={onRetry}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe("Could not load the skills");
    // The technical text sits folded inside the details, not in the sentence.
    const details = alert.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("skills.list: disk full");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("while a try runs, the notice stays and its button waits, busy", async () => {
    let settle = () => {};
    const onRetry = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    render(
      <LoadError title="Could not load the skills" error={new Error("x")} onRetry={onRetry} />,
    );
    const button = screen.getByRole("button", { name: "Try again" }) as HTMLButtonElement;
    button.focus();
    fireEvent.click(button);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("alert")).toBeDefined();
    // It waits without leaving the keyboard nowhere, and a second press does nothing.
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);

    await act(async () => settle());
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(button.getAttribute("aria-disabled")).toBeNull();
  });
});

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useCallback, useRef, useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { Dialog } from "./Dialog";
import { useDismiss } from "./useDismiss";

afterEach(cleanup);

/** The keyboard goes back once the closed dialog is out of the page. */
const settle = () => act(() => Promise.resolve());

const focused = () => document.activeElement;

/** A popover that opens a dialog and stays open behind it, as the context meter does. */
function Popped() {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);
  return (
    <div ref={root}>
      <button type="button" onClick={() => setOpen(!open)}>
        Meter
      </button>
      {open && (
        <div role="dialog" aria-label="Space">
          <button type="button" onClick={() => setAsking(true)}>
            Fresh
          </button>
        </div>
      )}
      {asking && (
        <Dialog title="Sure?" onClose={() => setAsking(false)}>
          <p>Words</p>
        </Dialog>
      )}
    </div>
  );
}

describe("a popover behind a dialog", () => {
  test("waits: Escape closes the dialog, then the popover", async () => {
    render(<Popped />);
    fireEvent.click(screen.getByRole("button", { name: "Meter" }));
    const fresh = screen.getByRole("button", { name: "Fresh" });
    fresh.focus();
    fireEvent.click(fresh);
    fireEvent.keyDown(focused() as Element, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog", { name: "Sure?" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Space" })).toBeDefined();
    expect(focused()).toBe(fresh);
    fireEvent.keyDown(fresh, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Space" })).toBeNull();
  });

  test("a click in the dialog leaves it open", () => {
    render(<Popped />);
    fireEvent.click(screen.getByRole("button", { name: "Meter" }));
    fireEvent.click(screen.getByRole("button", { name: "Fresh" }));
    fireEvent.pointerDown(screen.getByRole("dialog", { name: "Sure?" }));
    expect(screen.getByRole("dialog", { name: "Space" })).toBeDefined();
  });
});

describe("one dialog put in place of another", () => {
  test("the keyboard goes back to what opened the first", async () => {
    function Steps() {
      const [step, setStep] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setStep(1)}>
            Open
          </button>
          {step === 1 && (
            <Dialog title="First" onClose={() => setStep(0)}>
              <button type="button" onClick={() => setStep(2)}>
                Next
              </button>
            </Dialog>
          )}
          {step === 2 && (
            <Dialog title="Second" onClose={() => setStep(0)}>
              <p>Sure?</p>
            </Dialog>
          )}
        </>
      );
    }
    render(<Steps />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    const next = screen.getByRole("button", { name: "Next" });
    next.focus();
    fireEvent.click(next);
    await settle();
    expect(focused()).toBe(screen.getByRole("dialog", { name: "Second" }));
    fireEvent.keyDown(focused() as Element, { key: "Escape" });
    await settle();
    expect(focused()).toBe(opener);
  });
});

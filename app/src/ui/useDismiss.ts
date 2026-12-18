import { type RefObject, useEffect } from "react";
import { allowedIn, topLayer } from "./modalStack";

/**
 * Closes a popover on Escape or a click outside `root`, while it is open.
 * The Escape is taken first (in the capture phase) and marked handled, so a
 * dialog the popover sits in stays open (modalStack.ts), whichever listened
 * first. A popover left open behind a dialog waits: the dialog has the
 * Escape and the clicks, and the popover keeps the button that opened it.
 * `close` hears which of the two it was.
 */
export function useDismiss(
  open: boolean,
  root: RefObject<HTMLElement | null>,
  close: (by: "escape" | "outside") => void,
) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const behind = () => {
      const top = topLayer();
      return top !== undefined && root.current !== null && !allowedIn(top, root.current);
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !behind()) {
        close("outside");
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !behind()) {
        event.preventDefault();
        close("escape");
      }
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, root, close]);
}

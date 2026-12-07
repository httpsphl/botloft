// A long press, as phones do it (spec 28.12): a finger held still on
// something for a moment, or the browser's own long press (`contextmenu`,
// also a right click). Moving the finger, as to scroll, lets it go.

import { useEffect, useRef } from "react";

const HOLD_MS = 450;
/** How far the finger may move and still be holding still. */
const SLACK_PX = 10;

export function useLongPress(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  /** The finger's hold fired: the click that ends the press does nothing else. */
  const fired = useRef(false);
  const latest = useRef(onHold);
  latest.current = onHold;

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    start.current = null;
  };
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );
  const hold = (byFinger: boolean) => {
    clear();
    fired.current = byFinger;
    navigator.vibrate?.(10);
    latest.current();
  };

  return {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      fired.current = false;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => hold(true), HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => {
      const from = start.current;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > SLACK_PX) {
        clear();
      }
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      // The browser's own long press, unless the finger's already fired.
      if (!fired.current) {
        hold(false);
      }
    },
    onClickCapture: (event: React.MouseEvent) => {
      // A link under the finger does not open after a long press.
      if (fired.current) {
        event.preventDefault();
        event.stopPropagation();
        fired.current = false;
      }
    },
  };
}

// Dragging from one block of the map to another links them (spec 10.4): a
// dashed line follows the pointer from the block it left, the block under
// it lights up, and letting go there links the first to it. A press that
// does not move is a click, which chooses the block.

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import type { CrewId } from "../../lib/protocol.gen";
import type { Point } from "./layout";

/** How far the pointer goes before a press is a drag. */
const START_PX = 6;

export interface Dragging {
  from: CrewId;
  /** The pointer, in the map's own pixels; `null` before it moved. */
  at: Point | null;
  /** The other block under the pointer. */
  over: CrewId | null;
}

export function useDragLink({
  toMap,
  onLink,
}: {
  /** A point of the window in the map's own pixels. */
  toMap(x: number, y: number): Point | null;
  onLink(from: CrewId, to: CrewId): void;
}) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  /** The same, for the window's listeners. */
  const now = useRef<Dragging | null>(null);
  /** The block pressed, until the pointer is let go. */
  const pressed = useRef<CrewId | null>(null);
  /** The last press became a drag: the click after it is not a choice. */
  const dragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ toMap, onLink });
  latest.current = { toMap, onLink };

  const show = (next: Dragging | null) => {
    now.current = next;
    setDragging(next);
  };

  useEffect(() => () => stop.current?.(), []);

  const begin = (from: CrewId, x: number, y: number) => {
    stop.current?.();
    let moving = false;
    const move = (event: PointerEvent) => {
      if (!moving && Math.hypot(event.clientX - x, event.clientY - y) < START_PX) {
        return;
      }
      moving = true;
      dragged.current = true;
      const at = latest.current.toMap(event.clientX, event.clientY);
      show({ from, at, over: now.current?.over ?? null });
    };
    const finish = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", finish);
      stop.current = null;
      pressed.current = null;
      show(null);
    };
    const up = () => {
      const over = now.current?.over;
      finish();
      if (over && over !== from) {
        latest.current.onLink(from, over);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
    stop.current = finish;
  };

  /** What a block listens to: pressing starts, passing over marks it. */
  const handlers = (crewId: CrewId) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      // Only the main button (a finger or a pen is 0 too).
      if (event.button > 0) {
        return;
      }
      dragged.current = false;
      pressed.current = crewId;
      // A finger keeps the block it touched; the blocks it passes over
      // must hear it too.
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      begin(crewId, event.clientX, event.clientY);
    },
    onPointerEnter: () => {
      const from = pressed.current;
      if (from && from !== crewId) {
        dragged.current = true;
        show({ from, at: now.current?.at ?? null, over: crewId });
      }
    },
    onPointerLeave: () => {
      if (now.current?.over === crewId) {
        show({ ...now.current, over: null });
      }
    },
  });

  return {
    dragging,
    handlers,
    /** Whether the click that follows a press ends a drag. */
    wasDrag: () => dragged.current,
  };
}

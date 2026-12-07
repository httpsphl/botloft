// The left edge of a screen on top, on an installed phone: dragging from it
// moves the screen with the finger, and letting go far enough (or with a
// flick) closes it, as the system does elsewhere on an iPhone.

import { type RefObject, useRef } from "react";

/** How far, as a share of the width, or how fast (px per ms), closes it. */
const FAR = 0.35;
const FLICK = 0.5;
/** A flick still has to travel a little. */
const FLICK_MIN = 40;
/** How far the finger moves before the page decides it is a drag. */
const SLOP = 10;

export function EdgeStrip({
  layer,
  start,
  done,
}: {
  layer: RefObject<HTMLDivElement | null>;
  /** The drag began: the screen underneath must show. */
  start(): void;
  /** `true`: close the screen; `false`: it is back in place. */
  done(go: boolean): void;
}) {
  const drag = useRef<{ x: number; y: number; at: number; on: boolean; dx: number } | null>(null);
  const move = (dx: number) => {
    const node = layer.current;
    if (node) {
      node.style.transition = "none";
      node.style.transform = `translateX(${dx}px)`;
    }
  };
  const finish = (go: boolean) => {
    const node = layer.current;
    const state = drag.current;
    drag.current = null;
    if (!node || !state?.on) {
      return;
    }
    if (go) {
      node.style.setProperty("--from", `${state.dx}px`);
      done(true);
      return;
    }
    node.style.transition = "transform 180ms ease-out";
    node.style.transform = "translateX(0)";
    setTimeout(() => {
      node.style.transition = "";
      node.style.transform = "";
      done(false);
    }, 180);
  };
  return (
    <div
      aria-hidden
      className="fixed inset-y-0 left-0 z-40 w-5 touch-pan-y"
      onPointerDown={(event) => {
        if (event.pointerType === "mouse") {
          return;
        }
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
          on: false,
          dx: 0,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        if (!state) {
          return;
        }
        const dx = event.clientX - state.x;
        if (!state.on) {
          if (Math.abs(event.clientY - state.y) > SLOP) {
            drag.current = null;
          } else if (dx > SLOP) {
            state.on = true;
            start();
          }
          return;
        }
        state.dx = Math.max(0, dx);
        move(state.dx);
      }}
      onPointerUp={(event) => {
        const state = drag.current;
        if (!state) {
          return;
        }
        const speed = state.dx / Math.max(1, event.timeStamp - state.at);
        finish(state.dx > window.innerWidth * FAR || (state.dx > FLICK_MIN && speed > FLICK));
      }}
      onPointerCancel={() => finish(false)}
    />
  );
}

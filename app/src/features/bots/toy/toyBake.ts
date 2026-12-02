// The plush of a toy, ready before it shows (spec 44.2). Drawn still, the
// package builds a toy's material the first time it meets its shape at a
// size: about 80 ms for the plush, all at once. A sidebar of ten shapes
// would freeze the window for most of a second as it opens. So a toy is
// first drawn as the package draws it while it moves, with its smooth
// stand-in, and then drawn still with its plush one toy at a time, each in
// a moment the browser has nothing else to do. Toys that share a shape and
// a size share the material, so only the first of them costs anything.

import type { Toy } from "./toyClock";

const waiting: Toy[] = [];
/** Cancels the idle moment asked for, while one is. */
let pending: (() => void) | null = null;

/** The browser's next idle moment, or a short pause where there is none (tests, old WebViews). */
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 16);
  return () => clearTimeout(id);
}

function next(): void {
  pending = null;
  waiting.shift()?.draw(true);
  schedule();
}

function schedule(): void {
  if (pending || waiting.length === 0) return;
  pending = whenIdle(next);
}

/** Draws `toy` still, with its material, in the next idle moment after the ones before it. */
export function finishLater(toy: Toy): void {
  if (!waiting.includes(toy)) waiting.push(toy);
  schedule();
}

/** Forgets `toy`, as it leaves the page. */
export function forgetFinish(toy: Toy): void {
  const at = waiting.indexOf(toy);
  if (at >= 0) waiting.splice(at, 1);
  if (waiting.length === 0 && pending) {
    pending();
    pending = null;
  }
}

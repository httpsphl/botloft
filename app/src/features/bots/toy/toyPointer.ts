// The toys and the mouse (spec 15.3, 44.4): with the cursor near a toy
// (up to three times its size from its middle) its head and eyes turn to
// follow it; with the cursor resting there it holds still looking at it
// (its gaze, toyClock.ts), and turns back to the front when the cursor
// leaves. A click makes it hop and turn right round (ToyAvatar.tsx). One
// listener follows the cursor for every toy, and only while it moves; each
// step at most FPS times a second. Nothing follows while the window is out
// of sight or has no focus, or with less motion.

import { lessMotion, resting } from "../eyeMoments";
import { FPS } from "../flame";
import { liven, type Toy } from "./toyClock";

/** How long a toy keeps moving after the cursor last moved near it. */
const FOLLOW_MS = 600;
/** How far the cursor still pulls, in sizes of the toy from its middle. */
const REACH = 3;
/** The body sits a little below the middle of its box, as the package draws it. */
const RISE = 0.1;
/** A toy let go moves this long before it turns back to the front. */
const LET_GO_MS = 150;

interface Follower {
  toy: Toy;
  still(): boolean;
  following: boolean;
}

const followers = new Set<Follower>();
let last = 0;

/** Where the cursor is for a toy whose box is `box`: -1 to 1 across its head, and how hard it pulls. */
export function pullOf(
  box: DOMRect,
  x: number,
  y: number,
): { x: number; y: number; strength: number } {
  const head = box.width || 1;
  const dx = (x - (box.left + box.width / 2)) / head;
  const dy = (y - (box.top + box.height / 2 + RISE * head)) / head;
  const distance = Math.hypot(dx, dy);
  const strength = distance < 1 ? 1 : distance > REACH ? 0 : 1 - (distance - 1) / (REACH - 1);
  const scale = Math.max(1, distance);
  return { x: dx / scale, y: dy / scale, strength };
}

function letGo(one: Follower): void {
  if (!one.following) return;
  one.following = false;
  one.toy.gaze = null;
  one.toy.sim.setPointer(0, 0, 0);
  // One holding still on the cursor turns back to the front.
  liven(one.toy, LET_GO_MS);
}

function onMove(event: PointerEvent): void {
  const now = performance.now();
  if (now - last < 1000 / FPS) return;
  last = now;
  if (resting() || lessMotion()) return;
  for (const one of followers) {
    if (one.still()) continue;
    const box = one.toy.root.getBoundingClientRect();
    if (box.width === 0) continue;
    const pull = pullOf(box, event.clientX, event.clientY);
    if (pull.strength > 0) {
      // The moment first: a new one lets go of the pointer.
      liven(one.toy, FOLLOW_MS);
      one.toy.sim.setPointer(pull.x, pull.y, pull.strength);
      one.toy.gaze = pull;
      one.following = true;
    } else {
      letGo(one);
    }
  }
}

function onLeave(): void {
  for (const one of followers) letGo(one);
}

/** Lets `toy` follow the cursor while `still()` says no; returns what stops it. */
export function followMouse(toy: Toy, still: () => boolean): () => void {
  const one: Follower = { toy, still, following: false };
  if (followers.size === 0) {
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
  }
  followers.add(one);
  return () => {
    followers.delete(one);
    if (followers.size > 0) return;
    last = 0;
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("blur", onLeave);
  };
}

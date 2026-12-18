// When the toy mascots move (ToyAvatar.tsx). The renderer is costly per
// frame, and its own loop draws every mascot on every refresh of the
// screen, even asleep: 2 cores for 25 mascots in a test, more on a fast
// monitor. So it never runs its own loop. One timer of ours steps the
// mascots that move, FPS times a second, and stops when none does: a
// working mascot moves on and on, any other only until its rig has come to
// rest (motion/rig.ts), then holds still at no cost. Now and then a still
// mascot on screen makes one small move of its mood, so a still crew does
// not look frozen: one starts at a time, and never more than two move at
// once. Nothing moves while the window is out of sight or has no focus, or
// with less motion: what moved then stands in its pose at once, and the
// timer stops until that is over. A mascot scrolled out of view is not
// stepped.

import { resting } from "../eyeMoments";
import { FPS } from "../flame";

/** What the clock needs of a mascot: its rig and a way to draw it. */
export interface Toy {
  rig: {
    update(dt: number): void;
    /** Still in the pose it ends in, with nothing left to play. */
    readonly rested: boolean;
    setPointer(x: number, y: number, strength: number): void;
  };
  /** Draws the rig's pose; `still` when no motion follows. */
  draw(still: boolean): void;
  root: Element;
  /** Whether it is a still picture now, which nothing moves. */
  held?(): boolean;
  /** Stands in its pose at once, when nothing may move. */
  settle?(): void;
  /** A small move of its own, about once every `everyMs` while it holds still. */
  fidget?: { everyMs(): number; play(): void };
}

interface Ticking {
  toy: Toy;
  /** Moves on and on (it works). */
  always: boolean;
  /** Moves at least until then, in `performance.now()` time. */
  until: number;
  /** When it last moved, so a mascot that held still does not jump. */
  last: number;
  /** Drawn as it moved, not yet as still. */
  loose: boolean;
  seen: boolean;
}

/** How often a still mascot may be picked for a small move. */
const PICK_MS = 2000;
/** At most this many mascots that do not work move at once for one more to be picked. */
const AT_ONCE = 2;

const ticking = new Map<Toy, Ticking>();
let timer: ReturnType<typeof setTimeout> | undefined;
let picker: ReturnType<typeof setInterval> | undefined;
let random: () => number = Math.random;

const watcher =
  typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          for (const one of ticking.values()) {
            if (one.toy.root === entry.target) one.seen = entry.isIntersecting;
          }
        }
        // One that works may have just come into view with nothing else moving.
        kick();
      })
    : null;

function moving(one: Ticking, now: number): boolean {
  if (!one.seen || one.toy.held?.()) return false;
  return one.always || now < one.until || !one.toy.rig.rested;
}

function step(): void {
  timer = undefined;
  if (resting()) {
    // Nothing may move: none stays in mid-air or mid-blink until `wake` starts the timer again.
    for (const one of ticking.values()) {
      if (!one.loose) continue;
      one.toy.settle?.();
      one.toy.draw(true);
      one.loose = false;
    }
    return;
  }
  const now = performance.now();
  let any = false;
  for (const one of ticking.values()) {
    if (moving(one, now)) {
      if (!one.loose) one.last = now - 1000 / FPS;
      one.toy.rig.update(Math.min(0.1, (now - one.last) / 1000));
      one.toy.draw(false);
      one.last = now;
      one.loose = true;
      any = true;
    } else if (one.loose) {
      // Its last pose, again with its material baked as for a still picture.
      one.toy.draw(true);
      one.loose = false;
    }
  }
  if (any) timer = setTimeout(step, 1000 / FPS);
}

/** Makes sure the timer runs while some mascot moves. */
function kick(): void {
  if (timer !== undefined || resting()) return;
  timer = setTimeout(step, 1000 / FPS);
}

/** The window is back in sight or has the focus again, or less motion was turned off. */
const wake = (): void => kick();
const RESTS = ["data-hidden", "data-blurred", "data-motion"];
let waker: MutationObserver | undefined;

function watchRest(on: boolean): void {
  const less =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  if (on && !waker) {
    waker = new MutationObserver(wake);
    waker.observe(document.documentElement, { attributes: true, attributeFilter: RESTS });
    document.addEventListener("visibilitychange", wake);
    less?.addEventListener?.("change", wake);
  } else if (!on && waker) {
    waker.disconnect();
    waker = undefined;
    document.removeEventListener("visibilitychange", wake);
    less?.removeEventListener?.("change", wake);
  }
}

/** Whether `toy` would be seen moving now: on screen, in a window in sight and with the focus. */
export function watched(toy: Toy): boolean {
  return (ticking.get(toy)?.seen ?? true) && !resting();
}

/** Every couple of seconds, maybe one still mascot on screen makes a small move. */
function pick(): void {
  if (resting()) return;
  const all = [...ticking.values()];
  if (all.filter((one) => !one.always && one.loose).length >= AT_ONCE) return;
  for (const one of all) {
    const { fidget, held } = one.toy;
    if (!fidget || !one.seen || one.loose || one.always || held?.()) continue;
    if (random() < PICK_MS / fidget.everyMs()) {
      fidget.play();
      kick();
      return;
    }
  }
}

/** Starts stepping `toy` when it moves; returns what forgets it. */
export function join(toy: Toy, always: boolean): () => void {
  ticking.set(toy, { toy, always, until: 0, last: 0, loose: false, seen: true });
  watcher?.observe(toy.root);
  watchRest(true);
  if (always) kick();
  if (picker === undefined) picker = setInterval(pick, PICK_MS);
  return () => {
    ticking.delete(toy);
    watcher?.unobserve(toy.root);
    if (ticking.size > 0) return;
    if (timer !== undefined) clearTimeout(timer);
    if (picker !== undefined) clearInterval(picker);
    timer = undefined;
    picker = undefined;
    watchRest(false);
  };
}

/** Lets `toy` move on and on, or only until its rig rests. */
export function keepMoving(toy: Toy, always: boolean): void {
  const one = ticking.get(toy);
  if (!one) return;
  one.always = always;
  kick();
}

/** Lets `toy` move until its rig rests, and for `ms` at least. */
export function liven(toy: Toy, ms = 0): void {
  const one = ticking.get(toy);
  if (!one) return;
  one.until = Math.max(one.until, performance.now() + ms);
  kick();
}

/** For tests: the random source the small moves are picked with. */
export function pickWith(source: () => number): void {
  random = source;
}

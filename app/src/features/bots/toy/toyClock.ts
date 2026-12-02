// When the toy mascots move (ToyAvatar.tsx). The renderer is costly per
// frame, and its own loop draws every mascot on every refresh of the
// screen, even asleep: 2 cores for 25 mascots in a test, more on a fast
// monitor. So it never runs its own loop. One timer of ours steps the
// mascots that move, FPS times a second, and stops when none does: a
// working mascot moves on and on, any other only for a moment (a change
// of mood, a cheer, a look around), then holds still at no cost. Now and
// then an awake mascot on screen livens up for a few seconds, and a
// sleeping one stirs, so a still crew does not look frozen: one at a
// time, and never more than two at once. A moment ends with the mascot
// turned back to the front, on the ground and with its eyes open, so a
// still one never holds a glance to the side or hangs in a jump; one with
// the cursor resting near it ends on the cursor instead (its gaze). Nothing
// moves while the window is out of sight or has no focus, or with less
// motion; a mascot scrolled out of view is not stepped.

import { lessMotion, resting } from "../eyeMoments";
import { FPS } from "../flame";

/** The parts of the rig's pose that say whether it is at rest. */
export interface RestPose {
  yaw: number;
  y: number;
  sx: number;
  sy: number;
  blinkL: number;
  blinkR: number;
  lookX: number;
  lookY: number;
}

/** What the clock needs of a mascot: its rig (BotAvatarSim) and a way to draw it. */
export interface Toy {
  sim: {
    update(dt: number): void;
    readonly state: string;
    readonly pose: RestPose;
    setTurn(k: number): void;
    setPointer(x: number, y: number, strength: number): void;
    setJump(jump: { every: number }): void;
  };
  /** Draws the rig's pose; `still` when no motion follows. */
  draw(still: boolean): void;
  root: Element;
  /** What it looks at as it holds still, in place of the front: the cursor near it (toyPointer.ts). */
  gaze?: Gaze | null;
  /** Whether it is a still picture now, which no moment of its own wakes. */
  held?(): boolean;
}

/** Where the rig's head and eyes turn: -1 to 1 across its head, and how hard. */
export interface Gaze {
  x: number;
  y: number;
  strength: number;
}

interface Ticking {
  toy: Toy;
  /** Moves on and on (it works). */
  always: boolean;
  /** Moves until then (a moment), in `performance.now()` time. */
  until: number;
  /** When it last moved, so a mascot that held still does not jump. */
  last: number;
  /** Drawn as it moved, not yet as still. */
  loose: boolean;
  /** Since when it turns back to the front before holding still. */
  settling: number | null;
  seen: boolean;
}

/** How often moments are picked, and how long each lasts. */
const PICK_MS = 2000;
const AWAKE_EVERY_MS = 14000;
const AWAKE_FOR_MS = 2600;
const ASLEEP_EVERY_MS = 30000;
const ASLEEP_FOR_MS = 3200;
/** At most this many still mascots in a moment of their own at once. */
const AT_ONCE = 2;
/** Turning back to the front: at least this long, and never longer than that. */
const SETTLE_MIN_MS = 500;
const SETTLE_MAX_MS = 3000;
/** How far, in radians, a mascot holding a gaze may have its head turned (the package's 22°, and a little). */
const HELD_TURN = 0.45;
/** How often, in seconds, an awake mascot jumps in its moments, as the package has it. */
const JUMP_EVERY_S = 8;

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
      })
    : null;

function moving(one: Ticking, now: number): boolean {
  return one.seen && (one.always || now < one.until);
}

/**
 * Facing front, on the ground, unsquashed, its eyes open and on the owner.
 * `held`: on a gaze instead, so its head may be turned as far as the package
 * turns it to a pointer (22°), and its eyes anywhere.
 */
export function atRest(pose: RestPose, held = false): boolean {
  const turned = Math.abs(Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw)));
  return (
    turned < (held ? HELD_TURN : 0.05) &&
    Math.abs(pose.y) < 4 &&
    Math.abs(pose.sx - 1) < 0.04 &&
    Math.abs(pose.sy - 1) < 0.04 &&
    pose.blinkL < 0.1 &&
    pose.blinkR < 0.1 &&
    (held || Math.hypot(pose.lookX, pose.lookY) < 1.2)
  );
}

/** Free to look around and jump, as the package moves it. */
function loosen(one: Ticking): void {
  one.settling = null;
  one.toy.sim.setTurn(1);
  one.toy.sim.setPointer(0, 0, 0);
  one.toy.sim.setJump({ every: JUMP_EVERY_S });
}

/** Turns back to the front (or to its gaze): head and eyes on the middle of its face, no new jump. */
function settle(one: Ticking, now: number): void {
  one.settling = now;
  one.toy.sim.setTurn(0);
  const gaze = one.toy.gaze;
  if (gaze) one.toy.sim.setPointer(gaze.x, gaze.y, gaze.strength);
  else one.toy.sim.setPointer(0, 0, 1);
  one.toy.sim.setJump({ every: 0 });
}

function advance(one: Ticking, now: number): void {
  one.toy.sim.update(Math.min(0.1, (now - one.last) / 1000));
  one.toy.draw(false);
  one.last = now;
  one.loose = true;
}

function step(): void {
  timer = undefined;
  if (resting()) {
    timer = setTimeout(step, 250);
    return;
  }
  const now = performance.now();
  let any = false;
  for (const one of ticking.values()) {
    if (moving(one, now)) {
      advance(one, now);
      any = true;
      continue;
    }
    if (!one.loose) continue;
    if (one.settling === null) settle(one, now);
    const waited = now - (one.settling ?? now);
    const done =
      (waited >= SETTLE_MIN_MS && atRest(one.toy.sim.pose, Boolean(one.toy.gaze))) ||
      waited >= SETTLE_MAX_MS;
    if (one.seen && !done) {
      advance(one, now);
      any = true;
    } else {
      // Its last pose, again with its material baked as for a still picture.
      one.toy.draw(true);
      one.loose = false;
      one.settling = null;
    }
  }
  if (any) timer = setTimeout(step, 1000 / FPS);
}

/** Makes sure the timer runs while some mascot moves. */
function kick(): void {
  if (timer !== undefined || lessMotion()) return;
  timer = setTimeout(step, 1000 / FPS);
}

/** Every couple of seconds, maybe one still mascot on screen gets a moment. */
function pick(): void {
  if (resting()) return;
  const all = [...ticking.values()];
  if (all.filter((one) => !one.always && one.loose).length >= AT_ONCE) return;
  for (const one of all) {
    if (!one.seen || one.loose || one.toy.held?.()) continue;
    const asleep = one.toy.sim.state === "sleeping";
    const every = asleep ? ASLEEP_EVERY_MS : AWAKE_EVERY_MS;
    if (random() < PICK_MS / every) {
      liven(one.toy, asleep ? ASLEEP_FOR_MS : AWAKE_FOR_MS);
      return;
    }
  }
}

/** Starts stepping `toy` when it moves; returns what forgets it. */
export function join(toy: Toy, always: boolean): () => void {
  const now = performance.now();
  ticking.set(toy, { toy, always, until: 0, last: now, loose: false, settling: null, seen: true });
  watcher?.observe(toy.root);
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
  };
}

/** Lets `toy` move on and on, or only in its moments. */
export function keepMoving(toy: Toy, always: boolean): void {
  const one = ticking.get(toy);
  if (!one) return;
  one.always = always;
  if (always) {
    loosen(one);
    kick();
  }
}

/** Lets `toy` move for `ms` (a moment, a change of mood). */
export function liven(toy: Toy, ms: number): void {
  const one = ticking.get(toy);
  if (!one) return;
  const now = performance.now();
  if (!one.loose) one.last = now;
  if (!moving(one, now)) loosen(one);
  one.until = Math.max(one.until, now + ms);
  kick();
}

/** For tests: the random source the moments are picked with. */
export function pickWith(source: () => number): void {
  random = source;
}

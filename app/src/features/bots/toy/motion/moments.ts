// What a mascot does when it does not work (spec 44.4): the still pose of each
// mood, the scripts it plays when something happens to its agent, and the small
// ones it plays by itself. Each ends aiming its mood's pose, so it settles home.

import { between, pick, either as sideOf } from "./dice";
import { type Act, type Aim, FRONT, type Stage } from "./stage";

/** The still poses: each one is what the owner sees nearly all the time. */
export const HOMES = {
  awake: FRONT,
  /** Asleep: sunk low and spread, its head dropped to one side, eyes shut. The lids stay down under the sleeping eyes, so they never open on the way there. */
  asleep: { ...FRONT, pitch: -20, roll: 10, y: 5, squash: 0.16, lookY: -1, open: 0.3, doze: 1 },
  /** Waiting for the owner: up on its toes, head cocked, eyes up at them. */
  waiting: { ...FRONT, pitch: 10, roll: 13, y: -2.5, squash: -0.1, lookX: 0.8, lookY: 4 },
  /** At the usage limit: upright but leaning the other way, lids half down, eyes on the floor. */
  tired: { ...FRONT, pitch: -13, roll: -9, y: 1, squash: 0.05, lookX: -2, lookY: -4, open: 0.4 },
} satisfies Record<string, Aim>;

/** Aims there at `pace` and gives the seconds to wait after, for `yield go(...)`. */
function go(stage: Stage, to: Partial<Aim>, pace: number, wait: number): number {
  stage.aim(to, pace);
  return wait;
}

/** Ends a smiling moment: the smiling eyes turn back through a squint, and a blink hides it. */
function backToFront(stage: Stage): void {
  stage.blink();
  stage.aim({ ...FRONT }, 1);
  stage.aim({ smile: 0 }, 1.8);
}

/** Wakes: the lids part, a stretch up with the eyes soft, then a small hop and it is up. */
export const wake: Act = function* (stage) {
  yield go(stage, { doze: 0, open: 0.3, pitch: -8, roll: 5, lookY: 1 }, 1.8, 0.16);
  yield go(stage, { squash: -0.13, y: -4, pitch: 10, roll: -2, open: 0.3, lookY: 3 }, 1.2, 0.34);
  yield go(stage, { squash: 0.05, y: 0, pitch: -2, roll: 0, open: 1, lookY: 0 }, 1.7, 0.1);
  stage.aim({ ...FRONT }, 1.2);
  stage.hop({ height: 7, crouch: 0.06, depth: 0.06, lean: 4, land: 0.5 });
  yield 0.32;
  stage.blink();
  yield 0.1;
};

// The cheers start as the laptop closes in front of it (about 0.3 s), so each
// opens with a dip that the closing covers, and the gesture comes after.

/** Proud: rises up on its toes with a smile, holds it, and settles. */
function* proudCheer(stage: Stage, side: number) {
  yield go(stage, { squash: 0.07, y: 1, pitch: -4, smile: 0.6 }, 1.6, 0.26);
  stage.aim({ squash: -0.14, y: -4, pitch: 9, roll: 4 * side, smile: 1, lookY: 3 }, 1.3);
  yield 0.46;
  yield go(stage, { squash: 0.03, y: 0, pitch: 0, roll: 0, lookY: 1 }, 1.2, 0.22);
}

/** Two quick small hops, leaning one way then the other. */
function* hopsCheer(stage: Stage, side: number) {
  stage.aim({ smile: 1, lookY: 2 }, 1.4);
  stage.hop({ height: 10, crouch: 0.24, depth: 0.1, lean: 7 * side, land: 0.6 });
  yield 0.56;
  stage.hop({ height: 6, crouch: 0.06, depth: 0.05, lean: -7 * side, land: 0.5 });
  yield 0.36;
}

/** A deep, pleased nod, a bounce back up, and a second, smaller nod as it lands. */
function* nodCheer(stage: Stage) {
  yield go(stage, { squash: 0.1, y: 3, pitch: -26, smile: 0.7, lookY: -3 }, 1.3, 0.32);
  stage.aim({ squash: -0.06, y: 0, pitch: 8, smile: 1, lookY: 2.5 }, 1.5);
  stage.hop({ height: 8, crouch: 0.02, depth: 0.04, land: 0.5 });
  yield 0.36;
  yield go(stage, { squash: 0.04, pitch: -12, lookY: 0 }, 1.6, 0.16);
  yield go(stage, { squash: 0, pitch: 2 }, 1.3, 0.1);
}

/** Finished: the happiest moment, and the most frequent, so short, warm and varied. */
export const cheer: Act = function* (stage) {
  const side = sideOf(stage);
  const way = Math.floor(stage.random() * 3);
  if (way === 0) yield* proudCheer(stage, side);
  else if (way === 1) yield* hopsCheer(stage, side);
  else yield* nodCheer(stage);
  backToFront(stage);
  yield 0.2;
};

/** Falls asleep: the lids drop, the head nods, it catches itself once, then sinks. */
export const fallAsleep: Act = function* (stage) {
  // The sleeping eyes wait for the end: until then it is the lids that drop.
  stage.aim({ smile: 0, yaw: 0, lookX: 0, lookY: -1, doze: 0 }, 1.2);
  yield go(stage, { open: 0.35, pitch: -10, roll: 5, squash: 0.05, y: 1 }, 0.6, 0.55);
  yield go(stage, { open: 0.75, pitch: 0, roll: 1, squash: 0.01, y: 0 }, 1.4, 0.3);
  yield go(stage, { open: 0.45, pitch: -5 }, 0.8, 0.22);
  yield go(stage, { ...HOMES.asleep }, 0.8, 0.7);
};

/** Asks for the owner: a small polite hop, a cocked head with the eyes up, and back. */
export const call: Act = function* (stage) {
  // Mostly toward the side its head already leans, so the tilt is a nudge, not a swing.
  const tilt = stage.random() < 0.7 ? 17 : -9;
  yield go(stage, { squash: 0.06, pitch: 2, roll: 4 }, 2, 0.12);
  stage.hop({ height: 7, crouch: 0.06, depth: 0.07, lean: -3, land: 0.5 });
  yield go(stage, { squash: -0.1, y: -2.5, pitch: 14, roll: 2, lookY: 5, lookX: 0 }, 1.3, 0.48);
  yield go(stage, { roll: tilt, lookX: tilt > 0 ? 1 : -1 }, 1, 0.6);
  stage.blink();
  yield 0.35;
  yield go(stage, { ...HOMES.waiting }, 0.6, 0.5);
};

/** Waits patiently: rocks up onto its toes once and blinks, eyes still on the owner. */
const patient: Act = function* (stage) {
  yield go(stage, { squash: -0.14, y: -4, pitch: 13, lookY: 5 }, 0.7, 0.5);
  stage.blink();
  yield go(stage, { ...HOMES.waiting, squash: -0.06 }, 0.8, 0.45);
  stage.blink();
  yield go(stage, { ...HOMES.waiting }, 0.8, 0.8);
};

/** A real rest: nothing at all for a while, so the gestures around it read. */
const rest: Act = function* (stage) {
  yield between(stage, 2, 4.5);
};

/** Squished by the finger, it springs back up with a little hop. */
function* jolt(stage: Stage, side: number) {
  yield go(stage, { squash: 0.14, open: 0.5, pitch: -5 }, 3, 0.09);
  stage.aim({ squash: 0, open: 1, pitch: 6, smile: 1, lookY: 2 }, 1.6);
  stage.hop({ height: 9, crouch: 0.02, depth: 0.06, lean: 6 * side, land: 0.6 });
  yield 0.38;
  yield go(stage, { roll: -3 * side, pitch: 2 }, 1.5, 0.15);
}

/** Wobbles like jelly, smiling. */
function* wobble(stage: Stage, side: number) {
  stage.tap(1.6);
  stage.aim({ smile: 0.8 }, 2);
  for (const roll of [12, -9, 5]) {
    yield go(stage, { roll: roll * side, lookX: -0.12 * roll * side }, 2.4, 0.13);
  }
  yield go(stage, { roll: 0, lookX: 0 }, 1.6, 0.18);
}

/** Surprised: shoots up tall with a look up at the owner, blinks, and relaxes pleased. */
function* startle(stage: Stage, side: number) {
  yield go(stage, { squash: -0.13, y: -4, pitch: 11, lookY: 4.5, roll: 5 * side }, 3, 0.22);
  stage.blink();
  yield 0.18;
  stage.aim({ squash: 0.05, y: 0, pitch: 3, smile: 0.8, roll: -2 * side, lookY: 2 }, 1.4);
  stage.tap(0.6);
  yield 0.28;
}

/** The owner clicked it: a quick, delighted reaction. */
export const poke: Act = function* (stage) {
  const side = sideOf(stage);
  yield* pick(stage, [jolt, wobble, startle])(stage, side);
  backToFront(stage);
  yield 0.2;
};

/** Eyes first, then the head after them: to one side, to the other, back. */
const lookAround: Act = function* (stage) {
  const side = sideOf(stage);
  yield go(stage, { lookX: 3.5 * side, lookY: 0.5 }, 0.4, 0.3);
  yield go(stage, { yaw: 28 * side, roll: 3 * side, pitch: 3 }, 0.7, between(stage, 0.8, 1.2));
  stage.blink();
  yield go(stage, { lookX: -3.5 * side, lookY: -1 }, 0.4, 0.26);
  yield go(stage, { yaw: -22 * side, roll: -3 * side, pitch: -3 }, 0.6, between(stage, 0.7, 1.1));
  yield go(stage, { ...FRONT }, 0.6, 0.5);
};

/** A slow stretch up with the eyes shut, a little shake, and it settles. */
const stretch: Act = function* (stage) {
  yield go(stage, { squash: -0.13, y: -2, pitch: 9, open: 0.15, lookY: 2 }, 0.45, 0.9);
  yield go(stage, { squash: 0.05, y: 0, pitch: -2, open: 1, lookY: 0 }, 1.2, 0.16);
  for (const roll of [6, -5]) {
    yield go(stage, { roll }, 2, 0.13);
  }
  yield go(stage, { ...FRONT }, 1, 0.6);
};

/** Looks up at the owner, curious, with a double blink. */
const glance: Act = function* (stage) {
  const side = sideOf(stage);
  yield go(stage, { lookY: 3.5, lookX: 0.6 * side }, 0.6, 0.2);
  yield go(stage, { pitch: 9, roll: 9 * side, squash: -0.03 }, 0.8, 0.6);
  for (const wait of [0.3, 0.7]) {
    stage.blink();
    yield wait;
  }
  yield go(stage, { ...FRONT }, 0.6, 0.5);
};

/** Notices something on the floor beside it and peers at it. */
const peer: Act = function* (stage) {
  const side = sideOf(stage);
  yield go(stage, { lookX: 4 * side, lookY: -4 }, 0.6, 0.25);
  stage.aim({ yaw: 30 * side, pitch: -16, roll: 14 * side, x: 5 * side, squash: 0.03 }, 0.7);
  yield 0.9;
  // A small nod at what it found.
  yield go(stage, { pitch: -24 }, 1.8, 0.2);
  yield go(stage, { pitch: -14 }, 1.4, 0.5);
  yield go(stage, { ...FRONT }, 0.6, 0.6);
};

/** Hums to itself: a slow sway, side to side, eyes smiling. */
const hum: Act = function* (stage) {
  const side = sideOf(stage);
  stage.aim({ smile: 0.8, pitch: 4 }, 0.8);
  for (const k of [1, -1, 1, -1]) {
    yield go(stage, { roll: 8 * k * side, x: 2 * k * side }, 0.55, 0.5);
  }
  yield go(stage, { ...FRONT }, 0.6, 0.5);
};

/** Breathes in deep, swelling, and lets it out slowly. */
const deepBreath: Act = function* (stage) {
  // In: it swells and its head lifts a little; out: it sinks lower than before.
  yield go(stage, { squash: 0.07, y: 2, pitch: -12, roll: 7 }, 0.22, 1.4);
  yield go(stage, { squash: 0.2, y: 6, pitch: -22, roll: 11 }, 0.16, 1.6);
  yield go(stage, { ...HOMES.asleep }, 0.3, 0.4);
};

/** A dream: two small twitches, then still again. */
const dream: Act = function* (stage) {
  // The body's own pace sets how far a tap moves it, so it is reset first.
  stage.aim({ squash: HOMES.asleep.squash });
  for (const x of [2, -2]) {
    stage.tap(x > 0 ? 2 : 1.6);
    yield go(stage, { roll: 5, pitch: -14, x }, 3, 0.15);
    yield go(stage, { roll: 10, pitch: -20, x: 0 }, 1.3, 0.45);
  }
  yield go(stage, { ...HOMES.asleep }, 0.5, 1);
};

/** Turns over to lie with its head on the other side for a while, then back. */
const turnOver: Act = function* (stage) {
  yield go(stage, { squash: 0.08, y: 2, roll: 0 }, 0.45, 0.55);
  stage.aim({ squash: 0.16, y: 5, roll: -10 }, 0.4);
  stage.tap(0.5);
  yield between(stage, 1.8, 3);
  yield go(stage, { ...HOMES.asleep }, 0.25, 1.4);
};

/** A sigh: up a little, then all the air goes out of it. */
const sigh: Act = function* (stage) {
  yield go(stage, { squash: -0.03, y: -1, pitch: -2, open: 0.55, lookY: 0 }, 0.35, 0.9);
  yield go(stage, { squash: 0.11, y: 3, pitch: -15, roll: -9, open: 0.32, lookY: -3.5 }, 0.3, 1.3);
  yield go(stage, { ...HOMES.tired }, 0.35, 0.6);
};

/** Nods off: the lids close and the head sinks; it comes to, either with a start or slowly. */
const nodOff: Act = function* (stage) {
  stage.aim({ open: 0.08, pitch: -22, roll: -12, squash: 0.12, y: 4, lookY: -5 }, 0.28);
  yield between(stage, 1.2, 2.2);
  if (stage.random() < 0.55) {
    // Catches itself: a soft start for a tenth of a second, then up.
    yield go(stage, { open: 0.6, pitch: -14, lookY: -2 }, 0.6, 0.12);
    yield go(stage, { open: 1, pitch: 4, roll: -2, squash: -0.03, y: 0, lookY: 0 }, 1.2, 0.34);
  } else {
    // Comes back up slowly, as if it never slept.
    yield go(stage, { open: 0.7, pitch: -6, roll: -5, squash: 0.03, y: 1, lookY: -2 }, 0.45, 0.7);
  }
  stage.blink();
  yield 0.35;
  yield go(stage, { ...HOMES.tired }, 0.35, 0.7);
};

/** The small ones each mood plays by itself. */
export const FIDGETS = {
  awake: [lookAround, lookAround, glance, stretch, peer, hum],
  asleep: [deepBreath, deepBreath, dream, turnOver, rest],
  waiting: [call, patient, rest],
  tired: [sigh, nodOff, rest],
} satisfies Record<keyof typeof HOMES, Act[]>;

// Reading a book (props/book.ts), turned to itself: we never see its pages, so
// the reading is all in the eyes. They cross a line in a few stops and drop to
// the next, the head leans toward its page a beat later and stays there, and
// the body holds still. Now and then something small happens with a real rest
// after it, and a leaf turns over the spine.
//
// It faces us, so its left is our right: its first page is the one on our
// right, its eyes cross a line from our right to our left, and a leaf goes from
// our left over to our right. `side` is ours: 1 our right, -1 our left.

import { between, chance, count, type Steps } from "./dice";
import { FLAG } from "./props/prop";
import { mix } from "./spring";
import type { Act, Aim, Stage } from "./stage";

/** Sat over the book, the head a little down; the pose every rest comes back to. */
const SAT: Partial<Aim> = { pitch: -6, y: 1, squash: 0.02, yaw: 0, roll: 0, x: 0, open: 0.92 };
/**
 * The leaf's spring: slow, so it takes about a second to go over and can be followed at 42 px.
 * `ride` is timed to it: change one, change the other.
 */
const LEAF_PACE = 0.21;
/** The longest a `moment` takes, so one never pushes a leaf past its time. */
const MOMENT_S = 3.3;
/** Where the eyes are at the top of the page on `side`, at the start of its first line. */
const topOf = (side: number): Partial<Aim> => ({ lookX: side * 2.5 + 1.7, lookY: -1.8 });

/** Counts the seconds a part of the script waits, so a spread can keep to its time. */
interface Clock {
  t: number;
}
function* timed(steps: Steps, clock: Clock): Steps {
  for (const wait of steps) {
    clock.t += wait;
    yield wait;
  }
}

/** Only a wait, for `timed`. */
function* pause(seconds: number): Steps {
  yield seconds;
}

/** Takes the book out at its place, no leaf on its way, while it looks down and dips. */
function* begin(stage: Stage): Steps {
  stage.hold("book");
  // At once: the old thing leaves as it was and the book comes out like this (rig.ts), never
  // where that thing was, tilted as it was, or with the leaf its `play` would turn.
  stage.aim({ propX: 0, propY: 0, propTurn: FLAG, propPlay: 0 }, 6);
  // The eyes go down at once, out of the way of what it held; the body follows a little later,
  // a little deeper or shallower, so two mascots that start together never move as one. Not too
  // deep: the book overshoots a little as it comes out, and the eyes must stay clear of it.
  stage.aim({ lookX: 0, lookY: -3 });
  const lead = between(stage, 0.05, 0.15);
  yield lead;
  const dip = between(stage, 0.8, 1.1);
  stage.aim({ yaw: 0, roll: 0, x: 0, pitch: -6.5 * dip, y: 2.5 * dip, squash: 0.05 * dip }, 1.1);
  stage.aim({ smile: 0, doze: 0, open: 1 }, 1.1);
  yield 0.47;
  stage.tap(0.3);
  stage.aim(SAT, 0.7);
  yield 0.3;
}

/** The eyes go first; the head follows a beat later, never as far. */
function* glance(stage: Stage, eyes: Partial<Aim>, head: Partial<Aim>, pace = 0.6): Steps {
  stage.aim(eyes);
  yield between(stage, 0.08, 0.14);
  stage.aim(head, pace);
}

/** Reads one line of the page on `side`, the eyes crossing it in a few stops. */
function* line(stage: Stage, side: number, row: number, pace: number): Steps {
  const y = -2 - row * 0.5 + between(stage, -0.2, 0.2);
  const from = side * 2.5 + 1.7 + between(stage, -0.3, 0.3);
  const to = side * 2.5 - 1.7 + between(stage, -0.3, 0.3);
  // Back to the start of the line and down one, in one quick move.
  stage.aim({ lookX: from, lookY: y });
  yield between(stage, 0.25, 0.45) * pace;
  for (let stops = count(stage, 2, 4), stop = 1; stop <= stops; stop++) {
    stage.aim({ lookX: mix(from, to, stop / stops), lookY: y + between(stage, -0.1, 0.1) });
    yield between(stage, 0.2, 0.5) * pace;
  }
  // Back over a word it missed, or a line that takes a moment to sink in.
  if (chance(stage, 0.12)) {
    stage.aim({ lookX: mix(from, to, 0.45) });
    yield between(stage, 0.4, 0.7);
  } else if (chance(stage, 0.2)) yield between(stage, 0.4, 0.9);
}

/** Reads the page on `side` until `done` says the spread has had its time. */
function* page(stage: Stage, side: number, done: () => boolean): Steps {
  // One soft lean toward the page, a beat after the eyes, held for the whole page: the eyes do
  // the reading, the head only shows which page it is on.
  const lean = {
    ...SAT,
    roll: side * between(stage, 1, 2),
    yaw: side * between(stage, 0.4, 1.6),
    pitch: between(stage, -6.8, -5.4),
  };
  yield* glance(stage, topOf(side), lean, 0.7);
  const pace = between(stage, 0.8, 1.2);
  for (let row = 0; row < 4 && (row === 0 || !done()); row++) yield* line(stage, side, row, pace);
}

/** A small human moment with a rest after it; `side` is the page it is on. */
function* moment(stage: Stage, side: number): Steps {
  const which = stage.random();
  if (which < 0.3) {
    // Looks up from the page to think, then back down.
    const up = { ...SAT, pitch: -1, y: 0, squash: 0, yaw: side * 3 };
    yield* glance(
      stage,
      { lookX: side * between(stage, 1, 2.5), lookY: between(stage, 1.2, 2.4) },
      up,
      0.5,
    );
    yield between(stage, 1, 2);
    if (chance(stage, 0.4)) stage.blink();
    yield* glance(stage, { lookX: side * 1.8, lookY: -2 }, { ...SAT, yaw: side * 1.2 }, 0.5);
  } else if (which < 0.5) {
    // A line that pleases it: a small smile and a nod, and the smile goes again.
    stage.aim({ smile: 0.5 }, 1);
    yield 0.2;
    stage.tap(0.35);
    stage.aim({ pitch: -9.5 }, 0.9);
    yield 0.3;
    stage.aim({ pitch: -6 }, 0.6);
    yield between(stage, 0.9, 1.4);
    stage.aim({ smile: 0 }, 0.6);
  } else if (which < 0.7) {
    // Leans in over a hard bit, and sits back.
    yield* glance(stage, { lookY: -3.4 }, { pitch: -10, y: 2.2, squash: 0.045, open: 0.85 }, 0.5);
    yield between(stage, 1.2, 2);
    stage.aim(SAT, 0.45);
  } else if (which < 0.85) {
    // A slow blink, a long one.
    stage.aim({ open: 0.1 }, 1.4);
    yield 0.4;
    stage.aim({ open: 0.92 }, 0.9);
  } else {
    // Settles the book in its hands.
    stage.aim({ propY: 1.4, propX: side }, 0.8);
    yield 0.45;
    stage.aim({ propY: 0, propX: 0 }, 0.8);
  }
  yield between(stage, 0.5, 1);
}

/**
 * The leaf: the eyes go to its corner and hold there, it turns, the eyes ride it over, rest a
 * moment once it is down, and drop to the top of the new page. `clock` starts as it goes over.
 */
function* turnLeaf(stage: Stage, playUp: boolean, clock: Clock): Steps {
  // Only now, the last leaf many seconds down, does this one learn which way to go: flipped any
  // sooner, a leaf not quite down would show again for a frame.
  stage.aim({ propTurn: playUp ? FLAG : -FLAG }, 6);
  yield* glance(stage, { lookX: -4, lookY: -2.1 }, { yaw: -1.5, roll: -1.2, pitch: -6.5 }, 0.5);
  yield between(stage, 0.35, 0.6);
  stage.aim({ propPlay: playUp ? 1 : 0 }, LEAF_PACE);
  stage.aim({ propY: 1.2 }, 0.3);
  clock.t = 0;
  yield* timed(ride(stage), clock);
}

/**
 * The eyes follow the leaf over the spine and land with it, then rest. Its waits are timed to
 * LEAF_PACE and to the part of `play` book.ts draws a leaf in (0.05 to 0.85): the eyes reach the
 * page on our right as the leaf lies down there. They look deepest over the spine, the book's
 * lowest part, where the leaf is held low under them.
 */
function* ride(stage: Stage): Steps {
  yield 0.3;
  stage.aim({ lookX: -1.6, lookY: -2.4 });
  yield 0.26;
  stage.aim({ lookX: 0.6, lookY: -2.6 });
  yield 0.2;
  stage.aim({ lookX: 3.4, lookY: -2 });
  yield 0.32;
  stage.aim({ yaw: 1.5, roll: 1.2, pitch: -6, propY: 0 }, 0.6);
  stage.tap(0.25);
  if (chance(stage, 0.5)) stage.blink();
  yield between(stage, 0.5, 0.9);
}

/** A breath between spreads, the body rising a little and settling. */
function* breath(stage: Stage): Steps {
  stage.aim({ y: -0.5, squash: -0.01 }, 0.6);
  yield between(stage, 0.7, 1.1);
  stage.aim({ y: 1, squash: 0.02 }, 0.6);
  yield 0.3;
}

/** Reading: a page and the next, now and then something small, and a leaf turns. */
export const read: Act = function* (stage) {
  // A leaf always turns from its right page to its left; this only says which end `play` runs
  // to this time, so it never has to run back.
  let playUp = true;
  // The seconds since the last leaf went over; the first spread is a short one.
  const clock: Clock = { t: 0 };
  yield* timed(begin(stage), clock);
  let span = between(stage, 5, 8);
  for (;;) {
    // A leaf goes over every six to fourteen seconds or so: the spread reads to its time, and
    // a moment only comes when there is time left for it.
    const half = () => clock.t > span * 0.45;
    const full = () => clock.t > span;
    for (const side of [1, -1]) {
      yield* timed(page(stage, side, side > 0 ? half : full), clock);
      if (clock.t < span - MOMENT_S && chance(stage, 0.6)) yield* timed(moment(stage, side), clock);
      else yield* timed(pause(between(stage, 0.2, 0.5)), clock);
    }
    yield* turnLeaf(stage, playUp, clock);
    playUp = !playUp;
    span = between(stage, 6, 10);
    if (chance(stage, 0.35)) yield* timed(breath(stage), clock);
  }
};

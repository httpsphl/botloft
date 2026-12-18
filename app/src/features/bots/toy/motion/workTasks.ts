// Working, each task in its own way (spec 44.4), the body alone telling it: one big, slow
// gesture per task that reads by its outline at 42 px, and real rests where only the eyes move.
// Thinking leans far over, head up; writing bows and nods along a line; reading runs the head
// along lines, lower each time; searching stretches tall to one side and goes low to the other;
// browsing wanders; running a command waits, settled; working the desktop follows a spot and
// presses. Timings are drawn each time, so no two agents keep step.

import type { Doing } from "../../mascotLook";
import { clamp, mix } from "./spring";
import type { Act, Aim, Stage } from "./stage";

type Moves = Generator<number, void, void>;

const between = (stage: Stage, low: number, high: number) => mix(low, high, stage.random());
const sign = (stage: Stage) => (stage.random() < 0.5 ? -1 : 1);
const count = (stage: Stage, low: number, top: number) => Math.floor(between(stage, low, top + 1));

/** Upright and facing the owner, so no task inherits the last one's stance. */
const NEUTRAL = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, squash: 0, lookX: 0, lookY: 0 };

/** Picks up the next thing: a short lift, a blink, a settle, each agent a little off the others. */
function* pickUp(stage: Stage): Moves {
  stage.aim({ ...NEUTRAL, open: 1, smile: 0, y: -4, squash: -0.04, pitch: 5 }, 1);
  yield 0.22;
  stage.tap(1.2);
  stage.aim({ y: 0, squash: 0, pitch: 0 }, 0.9);
  stage.blink();
  yield between(stage, 0.3, 1.1);
}

/** The eyes go first, the body follows a moment later at `pace`. */
function* lead(stage: Stage, eyes: Partial<Aim>, body: Partial<Aim>, pace: number): Moves {
  stage.aim(eyes, 1);
  yield 0.25;
  stage.aim(body, pace);
}

/** Holds the body still for about `seconds` while the eyes wander a little round (x, y). */
function* linger(stage: Stage, seconds: number, x: number, y: number, spread = 1.4): Moves {
  for (let left = seconds; left > 0.05; ) {
    const step = Math.min(left, between(stage, 0.8, 1.7));
    yield step;
    left -= step;
    const lookX = x + between(stage, -spread, spread);
    if (left > 0.05) stage.aim({ lookX, lookY: y + between(stage, -spread, spread) * 0.6 }, 0.8);
    if (stage.random() < 0.2) stage.blink();
  }
}

const think: Act = function* (stage) {
  yield* pickUp(stage);
  let side = sign(stage);
  let leaning = false;
  for (;;) {
    const deep = between(stage, 0.8, 1.15);
    if (!leaning) {
      // The eyes go up first, then the whole body leans far over, head lifted.
      const body = { roll: 14 * side * deep, x: 5 * side * deep, yaw: 12 * side, pitch: 11, y: -1 };
      yield* lead(stage, { lookX: 2.5 * side, lookY: 4.5 }, body, 0.28);
      leaning = true;
    }
    yield* linger(stage, between(stage, 1, 2.4), 2.5 * side, 4.5);
    const pick = stage.random();
    if (pick < 0.3) {
      // Turns it over: further over and further up, then down to the idea.
      stage.aim({ pitch: 17, roll: 18 * side * deep, x: 6.5 * side * deep, lookY: 5.5 }, 0.22);
      yield* linger(stage, between(stage, 1.4, 2.6), 1.5 * side, 5.5, 1);
      stage.aim({ pitch: 3, roll: 9 * side, x: 3 * side, lookX: 3 * side, lookY: 0.5 }, 0.28);
      yield* linger(stage, between(stage, 1.2, 2.2), 3 * side, 0.5);
    } else if (pick < 0.5) {
      // "Hm": a slow nod, then the head back up.
      stage.aim({ pitch: -4, y: 3, lookY: 0 }, 0.5);
      yield between(stage, 0.7, 0.9);
      stage.aim({ pitch: 12, y: -1, lookY: 4.5 }, 0.45);
    } else if (pick < 0.75) {
      // Looks across to the other side without leaving its lean.
      const body = { yaw: -10 * side, roll: 8 * side, x: 3 * side, pitch: 8 };
      yield* lead(stage, { lookX: -3 * side, lookY: 3 }, body, 0.28);
      yield* linger(stage, between(stage, 1.2, 2), -3 * side, 3, 1);
    } else {
      // Sinks into it a little, then rises with the thought.
      stage.aim({ y: 4, squash: 0.05, pitch: 2, roll: 9 * side, x: 3 * side, lookY: 1.5 }, 0.25);
      yield* linger(stage, between(stage, 1.4, 2.2), 2 * side, 1.5, 1);
    }
    leaning = pick >= 0.3 && pick < 0.5; // only the nod leaves its lean as it was
    if (stage.random() < 0.25) {
      // Now and then it comes through upright and takes the idea to the other side.
      side = -side;
      stage.aim({ ...NEUTRAL, pitch: 4, lookY: 2 }, 0.3);
      stage.blink();
      yield* linger(stage, between(stage, 1.2, 2), 0, 2);
      leaning = false;
    } else if (!leaning) stage.aim({ squash: 0 }, 0.4);
  }
};

const write: Act = function* (stage) {
  yield* pickUp(stage);
  for (;;) {
    for (let line = count(stage, 1, 4); line > 0; line--) {
      const nods = count(stage, 3, 5);
      const start = between(stage, -7, -3.5);
      const end = Math.min(6.5, start + nods * between(stage, 2.4, 3.2));
      const [dip, beat] = [between(stage, 7, 9), between(stage, 0.5, 0.95)];
      // Bowed over the start of the line, back there with a sweep after the first.
      stage.aim({ lookX: -2.5, lookY: -4.5 }, 1);
      stage.aim({ pitch: -17, y: 4, squash: 0.07, x: start, yaw: -8, roll: 0 }, 0.6);
      yield between(stage, 0.9, 1.3);
      for (let k = 1; k <= nods; k++) {
        const at = k / nods;
        // Down onto the work, moving along it...
        const x = mix(start, end, at - 0.4 / nods);
        stage.aim({ pitch: -24, y: dip + between(stage, 0, 2), x, lookX: mix(-2.5, 2.5, at) }, 0.8);
        yield between(stage, 0.38, 0.48);
        // ...and up a little, unhurried.
        stage.aim({ pitch: -16, y: 4, x: mix(start, end, at), yaw: mix(-8, 8, at) }, 0.6);
        yield beat + between(stage, 0, 0.2);
        if (k < nods && stage.random() < 0.2) yield between(stage, 0.5, 1.2);
      }
      yield* linger(stage, between(stage, 1, 2.6), 2.5, -4.5, 1);
      if (stage.random() < 0.25) {
        // Looks back over what it just wrote.
        stage.aim({ x: mix(start, end, 0.4), yaw: -3, pitch: -12, lookX: -2 }, 0.4);
        yield* linger(stage, between(stage, 1, 1.8), -2, -4, 1);
      }
    }
    if (stage.random() < 0.65) {
      // Straightens up and looks at what it wrote, its head a little to one side.
      const side = sign(stage);
      stage.aim({ ...NEUTRAL, pitch: 3, y: -1, squash: -0.02, yaw: 8 * side, roll: 9 * side }, 0.4);
      stage.aim({ lookY: -2 }, 0.8);
      stage.blink();
      yield* linger(stage, between(stage, 1.6, 3.4), 0, -2);
    }
  }
};

const read: Act = function* (stage) {
  yield* pickUp(stage);
  for (;;) {
    const lines = count(stage, 3, 5);
    for (let line = 0; line < lines; line++) {
      // Each line a little lower on the page.
      const sink = (line / Math.max(1, lines - 1)) * 9;
      const reach = between(stage, 3.5, 6.5);
      // Back to the start of the line, a quicker sweep than the reading.
      stage.aim({ lookX: -3, lookY: -3 }, 1);
      const from = { x: -6, yaw: -17, pitch: -6 - sink, y: 1 + sink / 2.6, roll: -2 };
      stage.aim(from, line ? 1 : 0.45);
      yield line ? between(stage, 0.55, 0.75) : 1.4;
      const steps = count(stage, 2, 4);
      for (let s = 1; s <= steps; s++) {
        const at = s / steps;
        // The eyes jump ahead, the head follows in a step.
        const body = { x: mix(-6, reach, at), yaw: mix(-17, 3 * reach, at), roll: mix(-2, 2, at) };
        yield* lead(stage, { lookX: mix(-3, 3, at) }, body, 0.6);
        yield between(stage, 0.7, 1.2);
      }
      if (stage.random() < 0.2) yield* linger(stage, between(stage, 0.8, 1.6), 3, -3, 0.8);
    }
    // The page done, it comes back up, blinks and takes a breath before the next.
    stage.aim({ ...NEUTRAL, pitch: 4, y: -1, lookY: 1.5 }, 0.45);
    stage.blink();
    yield* linger(stage, between(stage, 1.8, 3.2), 0, 1.5);
  }
};

const search: Act = function* (stage) {
  yield* pickUp(stage);
  let side = sign(stage);
  for (;;) {
    const lowFirst = stage.random() < 0.3;
    // Up on its toes, stretched tall, peeking over to one side; low on the other, looking under.
    const tall = { y: -4.5, squash: -0.09, x: 6 * side, roll: 9 * side, yaw: 24 * side, pitch: 8 };
    const low = { y: 4, squash: 0.08, x: -6 * side, roll: -7 * side, yaw: -24 * side, pitch: -10 };
    for (const high of lowFirst ? [false, true] : [true, false]) {
      const way = high ? side : -side;
      yield* lead(stage, { lookX: 4 * way, lookY: high ? 3 : -4 }, high ? tall : low, 0.45);
      yield* linger(stage, between(stage, 1.2, 2.2), 4 * way, high ? 3 : -4, 1.2);
      if (high && stage.random() < 0.35) {
        // A closer look over the edge.
        stage.aim({ x: 8 * side, roll: 13 * side, yaw: 30 * side, lookX: 5 * side }, 0.5);
        yield* linger(stage, between(stage, 1, 1.6), 5 * side, 3, 0.6);
      }
      if (stage.random() < 0.2) break;
    }
    // Back up in the middle, and a moment to think where next.
    stage.aim(NEUTRAL, 0.45);
    stage.blink();
    yield* linger(stage, between(stage, 1.2, 2.6), 0, 0);
    if (stage.random() < 0.5) side = -side;
  }
};

const browse: Act = function* (stage) {
  yield* pickUp(stage);
  let at = 0;
  for (;;) {
    // Ambles somewhere else on its patch in two easy steps, or shuffles along a little.
    const shuffle = stage.random() < 0.3;
    let to = clamp(at + sign(stage) * between(stage, 3, 4.5), -8, 8);
    if (!shuffle) to = clamp(at + (at > 0 ? -1 : 1) * between(stage, 7, 12), -8, 8);
    const way = Math.sign(to - at) || 1;
    const yaw = (shuffle ? 8 : between(stage, 14, 22)) * way;
    const eyes = { lookX: 3 * way, lookY: between(stage, -1, 1.5) };
    yield* lead(stage, eyes, { x: to, yaw, roll: 3 * way, pitch: 0, y: 0 }, 0.4);
    for (let step = shuffle ? 1 : 2; step > 0; step--) {
      yield between(stage, 0.35, 0.5);
      stage.tap(0.6);
    }
    yield between(stage, 0.5, 0.8);
    at = to;
    // Something catches its eye there: up on a shelf or down on a page.
    const up = sign(stage);
    const roll = between(stage, 0, 6) * way;
    stage.aim({ yaw: 8 * way, roll, pitch: 10 * up, y: -2 * up, lookX: way, lookY: 4 * up }, 0.5);
    yield* linger(stage, between(stage, 0.8, 3), 1.5 * way, 4 * up);
    const after = stage.random();
    if (after < 0.3) {
      // Glances back over its shoulder to where it was.
      stage.aim({ yaw: -15 * way, pitch: 2, y: 0, lookX: -3.5 * way, lookY: 0.5 }, 0.5);
      yield* linger(stage, between(stage, 1, 1.8), -3.5 * way, 0.5, 0.8);
    } else if (after < 0.5) {
      // Then the other way: down after up, up after down.
      stage.aim({ pitch: -10 * up, y: 2 * up, lookY: -4 * up }, 0.45);
      yield* linger(stage, between(stage, 1, 2), 1.5 * way, -4 * up);
    }
  }
};

const run: Act = function* (stage) {
  yield* pickUp(stage);
  // Settles down to wait: a little lower and wider, its eyes on the work.
  const settled = { y: 3, squash: 0.07, pitch: -5, lookY: -2.5 };
  stage.aim(settled, 0.4);
  yield* linger(stage, between(stage, 1.4, 2.4), 0, -2.5);
  let side = 0;
  for (;;) {
    const pick = stage.random();
    if (pick < 0.3) {
      // A slow shift of its weight onto the other foot, or back to the middle.
      side = side === 0 ? sign(stage) : stage.random() < 0.6 ? -side : 0;
      stage.aim({ x: 4.5 * side, roll: 7 * side, yaw: 6 * side, lookX: 1.5 * side }, 0.3);
      yield* linger(stage, between(stage, 0.9, 2), 1.5 * side, -2.5);
    } else if (pick < 0.5) {
      // Glances up to see how it is going, then back down.
      yield* lead(stage, { lookY: 3.5, lookX: between(stage, -2, 2) }, { pitch: 9, y: 0 }, 0.45);
      yield* linger(stage, between(stage, 1, 1.8), 0, 3.5, 1);
      stage.aim(settled, 0.4);
      yield* linger(stage, between(stage, 0.8, 1.8), 0, -2.5);
    } else if (pick < 0.7) {
      // Something lands: a small approving nod.
      yield* lead(stage, { lookY: -1 }, { pitch: -15, y: 6 }, 0.7);
      yield 0.45;
      stage.aim(settled, 0.55);
      stage.blink();
      yield* linger(stage, between(stage, 1, 2), 0, -2.5);
    } else if (pick < 0.85) {
      // Looks off to one side for a while, as if listening for it.
      const look = sign(stage);
      yield* lead(stage, { lookX: 3.5 * look, lookY: -0.5 }, { yaw: 16 * look, pitch: -1 }, 0.4);
      yield* linger(stage, between(stage, 1.2, 2), 3.5 * look, -0.5, 1);
      stage.aim({ ...settled, yaw: 6 * side, lookX: 1.5 * side }, 0.4);
      yield* linger(stage, between(stage, 0.8, 1.4), 1.5 * side, -2.5);
    } else yield* linger(stage, between(stage, 1.2, 2.2), 1.5 * side, -2.5);
  }
};

const control: Act = function* (stage) {
  yield* pickUp(stage);
  for (;;) {
    let nx = between(stage, -1, 1);
    const ny = between(stage, -0.6, 0.8);
    // The eyes find the spot, the head follows.
    const body = { yaw: 26 * nx, pitch: 12 * ny, x: 4 * nx, roll: 4 * nx };
    yield* lead(stage, { lookX: 4.5 * nx, lookY: 4 * ny }, body, 0.55);
    yield between(stage, 0.9, 1.3);
    if (stage.random() < 0.4) {
      // Follows something moving across, slowly.
      nx = clamp(nx + sign(stage) * between(stage, 0.7, 1.2), -1, 1);
      stage.aim({ lookX: 4.5 * nx }, 0.6);
      stage.aim({ yaw: 26 * nx, x: 4 * nx, roll: 4 * nx }, 0.35);
      yield between(stage, 1.5, 2.1);
    }
    // Presses: leans in and down, a firm dip, back; now and then twice.
    for (let press = Math.floor(between(stage, 0.8, 2.6)); press > 0; press--) {
      stage.aim({ pitch: 12 * ny - 8, y: 4, squash: 0.04 }, 0.9);
      yield 0.3;
      stage.tap(1);
      yield 0.2;
      stage.aim({ pitch: 12 * ny, y: 0, squash: 0 }, 0.6);
      yield 0.5;
    }
    yield* linger(stage, between(stage, 0.6, 2), 4.5 * nx, 4 * ny, 1);
  }
};

const ACTS: Record<Doing, Act> = { think, write, read, search, browse, run, control, ask: think };

export const workTasks = (doing: Doing | null): Act => ACTS[doing ?? "think"];

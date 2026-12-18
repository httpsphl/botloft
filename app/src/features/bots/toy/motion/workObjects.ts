// Working with a thing in hand. The laptop (workLaptop.ts) is the base: it
// writes, runs, browses and thinks there, so the thing changes hands less.
// Three tasks take their own thing: a lens to search, a book to read and a
// cursor to work the desktop. Each script works in beats and real rests: the
// eyes go first, the head follows a beat later, the body leans after them and
// settles last. A new thing comes out under a small gesture (a look down and
// a dip), so it never pops.

import type { Doing } from "../../mascotLook";
import { between, chance, type Steps } from "./dice";
import { LENS, TIP } from "./props/objects";
import { clamp, mix } from "./spring";
import type { Act, Aim, Prop, Stage } from "./stage";
import { workLaptop } from "./workLaptop";

/** A turn too small to see whose sign says which way `play` runs next (props/objects.ts). */
const FLAG = 0.4;

/** Takes `prop` out while it looks down and dips, and puts it at `place` before it shows. */
function* begin(stage: Stage, prop: Prop, place: Partial<Aim>): Steps {
  stage.hold(prop);
  stage.aim({ lookX: 0, lookY: -4.5 });
  stage.aim(
    { yaw: 0, roll: 0, x: 0, pitch: -11, y: 3, squash: 0.065, smile: 0, doze: 0, open: 1 },
    1.1,
  );
  yield 0.22;
  // The old thing is almost away and the new one not out yet.
  stage.aim(place, 6);
  yield 0.25;
  stage.tap(0.4);
  stage.aim({ pitch: -4, y: 0, squash: 0 }, 0.7);
  yield 0.3;
}

/**
 * Looks there (eyes -5 to 5) now; the head turns after them a beat later
 * and the body leans and shifts the same way, `k` as much.
 */
function* look(stage: Stage, lx: number, ly: number, k = 1, pace = 0.8): Steps {
  stage.aim({ lookX: lx, lookY: ly });
  yield 0.1;
  stage.aim({ yaw: lx * 2.6 * k, pitch: ly * 1.6, roll: lx * 0.9 * k, x: lx * 0.7 * k }, pace);
}

/** Where the eyes look to see the lens's glass when it is moved by (x, y). */
const toLens = (x: number, y: number): [number, number] => [
  clamp((LENS.x + x) / 6.5, -5, 5),
  clamp(-(LENS.below + y) / 3.4, -5, 2),
];

/** Places on the ground before it that the lens goes over: where the lens goes, and a look to the side. */
const SPOTS: [x: number, y: number, side: number][] = [
  [-9, 1, 0],
  [-3, 8, 0],
  [8, 11, 0],
  [12, 12, 3.6],
  [3, 3, 0],
];

/** Searching: it looks out, the lens goes there, it looks closer, and now and then it finds something. */
const search: Act = function* (stage) {
  yield* begin(stage, "lens", { propX: 0, propY: 0, propTurn: 0, propPlay: 0 });
  let at = 0;
  let rest = 4 + Math.floor(stage.random() * 4);
  for (;;) {
    // To another place: the eyes, the head a beat later, the lens after them.
    let next = Math.floor(stage.random() * SPOTS.length);
    if (next === at) next = (next + 1 + Math.floor(stage.random() * 3)) % SPOTS.length;
    at = next;
    const [sx, sy, side] = SPOTS[at] ?? [0, 0, 0];
    const px = sx + between(stage, -2.5, 2.5);
    const py = sy + between(stage, -2, 2);
    const [gx, ly] = toLens(px, py);
    const lx = side || gx;
    yield* look(stage, lx, ly, 1, between(stage, 0.7, 1));
    yield between(stage, 0.04, 0.12);
    stage.aim(
      { propX: px, propY: py, propTurn: between(stage, -12, 12) },
      between(stage, 0.5, 0.8),
    );
    yield between(stage, 0.7, 1.2);
    const odds = stage.random();
    if (odds < 0.15 && !side) {
      // A closer look: the glass comes up across the eye and goes back down.
      stage.aim({ lookX: -2, lookY: -0.5 });
      stage.aim({ propX: 19, propY: -14, propTurn: 0 }, 0.9);
      yield 0.12;
      stage.aim({ yaw: -7, pitch: 3, roll: -2.5, x: -1.5, y: 1 }, 0.8);
      yield between(stage, 0.4, 0.6);
      stage.aim({ propX: px, propY: py }, 0.8);
      yield* look(stage, lx, ly, 0.9);
      yield between(stage, 0.4, 0.7);
    } else if (odds < 0.55) {
      // Leans in over it, nose down, and lets it go a little further.
      stage.aim({ pitch: ly * 1.6 - 7, y: 3, squash: 0.04, roll: lx * 1.4 }, 0.7);
      stage.aim({ propX: px + (side ? 3 : -3) }, 0.4);
      yield between(stage, 0.7, 1.1);
      if (chance(stage, 0.35)) {
        // Found something: the glass glints and it straightens up.
        stage.aim({ propPlay: 1 }, 0.5);
        stage.aim({ lookX: lx * 0.4, lookY: 0.5 });
        yield 0.1;
        stage.aim({ y: -3.5, squash: -0.05, pitch: 5, roll: 0, yaw: lx * 1.2 }, 1.3);
        yield 0.28;
        stage.aim({ y: 0, squash: 0 }, 0.9);
        stage.tap(0.5);
        stage.blink();
        yield between(stage, 0.6, 0.9);
        stage.aim({ propPlay: 0 }, 0.4);
      } else {
        stage.aim({ y: 0, squash: 0 }, 0.7);
        stage.tap(0.3);
        yield between(stage, 0.2, 0.4);
      }
    }
    if (--rest <= 0) {
      // A real rest: the lens comes down and it looks to the owner.
      rest = 4 + Math.floor(stage.random() * 4);
      stage.aim({ propX: 3, propY: 6, propTurn: 0 }, 0.6);
      yield* look(stage, 0, 0.5, 0.5, 0.6);
      yield 0.5;
      stage.blink();
      yield between(stage, 1.2, 2.2);
    }
  }
};

/** Reading: line by line down one page and the other, then a page turns. */
const read: Act = function* (stage) {
  let flip = 1;
  yield* begin(stage, "book", { propX: 0, propY: 0, propTurn: FLAG, propPlay: 0 });
  for (;;) {
    for (const side of [-1, 1]) {
      const count = 2 + Math.floor(stage.random() * 4);
      // Each page its own way of sitting: how far it turns, how fast it reads.
      const turn = between(stage, 2.5, 9);
      const sweep = between(stage, 2, 5.5);
      const pace = between(stage, 0.8, 1.25);
      // Some pages it reads with its eyes alone, the head held over the page.
      const held = chance(stage, 0.4);
      if (held) stage.aim({ yaw: side * turn, pitch: -8, roll: side * 2.5, x: side * 2 }, 0.5);
      for (let line = 0; line < count; line++) {
        // The eyes go back to the start of the line, the head after them with a small nod.
        const y = -1.6 - line * 0.4;
        const from = side < 0 ? -4.2 : 0.8;
        const to = side < 0 ? -0.8 : 4.2;
        stage.aim({ lookX: from, lookY: y });
        yield 0.1;
        const pitch = -5 - line * 1.1;
        if (!held) {
          const head = { yaw: side * turn - sweep, pitch: pitch - 3, roll: side * 2.5 };
          stage.aim({ ...head, x: side * 2 }, 0.7);
        }
        yield between(stage, 0.25, 0.45) * pace;
        if (!held) stage.aim({ pitch }, 0.6);
        const steps = 2 + Math.floor(stage.random() * 3);
        for (let step = 1; step <= steps; step++) {
          const k = step / steps;
          stage.aim({ lookX: mix(from, to, k) });
          yield 0.1;
          if (!held) stage.aim({ yaw: side * turn + mix(-sweep, sweep, k) }, 0.45);
          yield between(stage, 0.2, 0.5) * pace;
        }
        if (chance(stage, 0.12)) {
          // Back over a word it missed.
          stage.aim({ lookX: mix(from, to, 0.5) });
          yield between(stage, 0.35, 0.6);
          stage.aim({ lookX: to });
          yield 0.25;
        }
        // Some lines take a moment to sink in, so no two readers keep the same beat.
        if (chance(stage, 0.3)) yield between(stage, 0.4, 1.3);
      }
      stage.tap(0.3);
      yield between(stage, 0.3, 0.8);
      const odds = stage.random();
      if (odds < 0.22) {
        // Looks up from the page to think, then back down.
        yield* look(stage, side * between(stage, 1, 2.5), 1.5, 0.6, 0.6);
        yield 0.5;
        stage.blink();
        yield between(stage, 0.8, 1.6);
      } else if (odds < 0.4) {
        // Stays on the last line a while, quite still.
        stage.aim({ pitch: -10, y: 1.5, squash: 0.03 }, 0.5);
        yield between(stage, 1, 1.8);
        stage.aim({ y: 0, squash: 0 }, 0.6);
      }
    }
    // The page: the eyes to its corner, then over to the left with it.
    yield* look(stage, 3.6, -2.2, 1, 0.8);
    yield 0.35;
    stage.aim({ propPlay: flip > 0 ? 1 : 0 }, 0.42);
    yield 0.3;
    stage.aim({ lookX: 0, lookY: -1.6 });
    yield 0.2;
    stage.aim({ lookX: -3.6, lookY: -2.2 });
    stage.aim({ yaw: -9, roll: -3, x: -2 }, 0.55);
    yield 0.5;
    stage.tap(0.55);
    stage.blink();
    yield 0.35;
    flip = -flip;
    stage.aim({ propTurn: FLAG * flip }, 2);
    yield between(stage, 0.3, 0.6);
    if (chance(stage, 0.3)) {
      // A breath between pages: it sits up and looks out a moment.
      yield* look(stage, between(stage, -2, 2), 1, 0.5, 0.6);
      stage.aim({ y: -1.5, squash: -0.02 }, 0.6);
      yield between(stage, 0.9, 1.5);
      stage.aim({ y: 0, squash: 0 }, 0.6);
    }
  }
};

/** Where the eyes look to see the cursor's tip when it is moved by `x`. */
const toCursor = (x: number): number => clamp((x + TIP.x) / 9, -5, 5);

/** Working the desktop: the eyes go where the cursor will, the head after them, then the cursor, then a press. */
const control: Act = function* (stage) {
  let flip = 1;
  let x = 6;
  let y = 12;
  yield* begin(stage, "cursor", { propX: x, propY: y, propTurn: FLAG, propPlay: 0 });
  for (;;) {
    // Far across, past its own sides; over the body only below the face.
    let nx = between(stage, -49, 47);
    for (let tries = 0; tries < 4 && Math.abs(nx - x) < 25; tries++) nx = between(stage, -49, 47);
    const ny = Math.abs(nx + TIP.x) < 36 ? between(stage, 12, 20) : between(stage, -24, 14);
    const lx = toCursor(nx);
    const ly = clamp(-(ny + TIP.y - 4) / 6, -5, 4);
    yield* look(stage, lx, ly);
    yield 0.06;
    stage.aim({ propX: nx, propY: ny }, Math.abs(nx - x) > 30 ? 0.7 : 0.9);
    yield between(stage, 0.45, 0.65);
    x = nx;
    y = ny;
    if (chance(stage, 0.3)) {
      // Not quite there: a short move on, the eyes first.
      x = clamp(x + between(stage, 7, 11) * (x > 0 ? -1 : 1), -49, 47);
      stage.aim({ lookX: toCursor(x) });
      yield 0.1;
      stage.aim({ propX: x }, 1.1);
      stage.aim({ yaw: toCursor(x) * 2.6 }, 0.7);
      yield between(stage, 0.3, 0.5);
    }
    if (chance(stage, 0.8)) {
      // The press: the cursor and the whole body go down with it.
      const drag = chance(stage, 0.2);
      stage.aim({ propY: y + 2.5, pitch: ly * 1.6 - 4, y: 1.5, squash: 0.05 }, 2);
      stage.tap(0.8);
      stage.aim({ propPlay: flip > 0 ? 1 : 0 }, 0.9);
      yield 0.14;
      if (drag) {
        // Held down, it pulls the thing along before it lets go.
        x = clamp(x + (x > 0 ? -1 : 1) * between(stage, 14, 22), -49, 47);
        stage.aim({ propX: x }, 0.5);
        yield* look(stage, toCursor(x), ly, 1, 0.5);
        yield between(stage, 0.5, 0.7);
      }
      stage.aim({ propY: y, pitch: ly * 1.6, y: 0, squash: 0 }, 1);
      yield 0.45;
      if (!drag && chance(stage, 0.2)) {
        // A second press, smaller.
        stage.aim({ propY: y + 2, squash: 0.035 }, 2);
        stage.tap(0.5);
        yield 0.12;
        stage.aim({ propY: y, squash: 0 }, 1);
        yield 0.2;
      }
      flip = -flip;
      stage.aim({ propTurn: FLAG * flip }, 2);
    }
    if (chance(stage, 0.3)) {
      yield between(stage, 0.4, 0.7);
      yield* look(stage, 0, 0.5, 0.4, 0.6);
    }
    yield between(stage, 0.5, 1.6);
  }
};

const ACTS: Partial<Record<Doing, Act>> = { search, read, control };

/** The script for `doing`: its own thing for search, read and control, the laptop for the rest. */
export const workObjects = (doing: Doing | null): Act =>
  ACTS[doing ?? "think"] ?? workLaptop(doing);

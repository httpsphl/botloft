// Working with a thing in hand. The laptop (workLaptop.ts) is the base: it
// writes, runs, browses and thinks there, so the thing changes hands less.
// Three tasks take their own thing: a lens to search, a book to read
// (workRead.ts) and a cursor to work the desktop. Each script works in beats and real rests: the
// eyes go first, the head follows a beat later, the body leans after them and
// settles last. A new thing comes out under a small gesture (a look down and
// a dip), so it never pops.

import type { Doing } from "../../mascotLook";
import { between, chance, type Steps } from "./dice";
import { LENS, TIP } from "./props/objects";
import { FLAG } from "./props/prop";
import { clamp } from "./spring";
import type { Act, Aim, Prop, Stage } from "./stage";
import { workLaptop } from "./workLaptop";
import { read } from "./workRead";

/** Takes `prop` out at `place` while it looks down and dips. */
function* begin(stage: Stage, prop: Prop, place: Partial<Aim>): Steps {
  stage.hold(prop);
  // Its place at once: the old thing leaves where it was and this one comes out here (rig.ts).
  stage.aim(place, 6);
  stage.aim({ lookX: 0, lookY: -4.5 });
  stage.aim(
    { yaw: 0, roll: 0, x: 0, pitch: -11, y: 3, squash: 0.065, smile: 0, doze: 0, open: 1 },
    1.1,
  );
  yield 0.47;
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

/** Where the eyes look to see the cursor's tip when it is moved by `x`, and by `y`. */
const toCursor = (x: number): number => clamp((x + TIP.x) / 9, -5, 5);
const downTo = (y: number): number => clamp(-(y + TIP.y - 4) / 6, -5, 4);

/**
 * Where the cursor goes: up beside the face only out past its sides, anywhere else only under
 * it. The arrow points up and to our left and trails to our right, so on our left it has to be
 * further out to leave the eyes alone, which turn its way to look at it.
 */
const DESK = { from: -56, to: 47, left: -48, right: 39, top: -24, under: 12, low: 20 };
const beside = (x: number): boolean => x <= DESK.left || x >= DESK.right;

/**
 * Moves the cursor from (x, y) to (nx, ny) round the face, never over it: down first when it is
 * up beside the face, out first when it is to go up there.
 */
function* go(stage: Stage, x: number, y: number, nx: number, ny: number): Steps {
  const far = Math.abs(nx - x) > 30;
  const pace = far ? 0.7 : 0.9;
  const same = beside(x) && beside(nx) && nx * x > 0;
  if (!same && y < DESK.under) {
    stage.aim({ propY: Math.max(ny, DESK.under + 2) }, 1.3);
    yield 0.16;
    stage.aim({ propX: nx, propY: ny }, pace);
  } else if (!same && ny < DESK.under) {
    stage.aim({ propX: nx }, pace);
    // A far one goes slower: it is out past the face only a little later.
    yield far ? 0.36 : 0.26;
    stage.aim({ propY: ny }, pace);
  } else stage.aim({ propX: nx, propY: ny }, pace);
}

/** Working the desktop: the eyes go where the cursor will, the head after them, then the cursor, then a press. */
const control: Act = function* (stage) {
  let flip = 1;
  let x = 6;
  let y = DESK.under;
  yield* begin(stage, "cursor", { propX: x, propY: y, propTurn: FLAG, propPlay: 0 });
  for (;;) {
    // Far across: out beside the face, or under it over the body.
    let nx = between(stage, DESK.from, DESK.to);
    for (let tries = 0; tries < 4 && Math.abs(nx - x) < 25; tries++)
      nx = between(stage, DESK.from, DESK.to);
    // Up beside the face only from under it or from the same side: it never crosses at that height.
    const up = beside(nx) && (y >= DESK.under || nx * x > 0);
    const ny = up ? between(stage, DESK.top, 14) : between(stage, DESK.under, DESK.low);
    let ly = downTo(ny);
    yield* look(stage, toCursor(nx), ly);
    yield 0.06;
    yield* go(stage, x, y, nx, ny);
    yield between(stage, 0.45, 0.65);
    x = nx;
    y = ny;
    if (chance(stage, 0.3)) {
      // Not quite there: a short move on, the eyes first. Along the body under the face, up or
      // down beside it.
      const more = between(stage, 7, 11);
      if (y >= DESK.under) x = clamp(x + more * (x > 0 ? -1 : 1), DESK.from, DESK.to);
      else y = clamp(y + more * (y > -5 ? -1 : 1), DESK.top, 14);
      ly = downTo(y);
      stage.aim({ lookX: toCursor(x), lookY: ly });
      yield 0.1;
      stage.aim({ propX: x, propY: y }, 1.1);
      stage.aim({ yaw: toCursor(x) * 2.6, pitch: ly * 1.6 }, 0.7);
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
        // Held down, it pulls the thing along before it lets go: across under the face, down
        // or up beside it.
        const pull = between(stage, 14, 22);
        if (y >= DESK.under) x = clamp(x + (x > 0 ? -1 : 1) * pull, DESK.from, DESK.to);
        else y = clamp(y + (y > -5 ? -1 : 1) * pull, DESK.top, 14);
        ly = downTo(y);
        stage.aim({ propX: x, propY: y + 2.5 }, 0.5);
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

/** The script for `doing`: its own thing to search, read and work the desktop, the laptop for the rest. */
export function workObjects(doing: Doing | null): Act {
  switch (doing) {
    case "search":
      return search;
    case "read":
      return read;
    case "control":
      return control;
    default:
      return workLaptop(doing);
  }
}

import { describe, expect, test } from "vitest";
import { outlineOf, TOY_SHAPES } from "../../toyLook";
import { ToyRig } from "../rig";
import { FRONT, type Held } from "../stage";
import { read } from "../workRead";
import { book, pageTop } from "./book";
import { along, FLAG, type Paint } from "./prop";

/** How far to each side of the middle the eyes may be, looking down to one side of the page. */
const MIDDLE = 22;

/**
 * A canvas that only notes what was drawn on it: how high it went over the middle (where the eyes
 * are), how high anywhere, how low, and how far out at the sides it stood over the pages' edge
 * under it (for a face whose eyes are `eyes`).
 */
function sketch(eyes = 0) {
  const seen = {
    middle: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    low: Number.NEGATIVE_INFINITY,
    over: Number.NEGATIVE_INFINITY,
  };
  const calls: unknown[] = [];
  const note = (x: number, ...ys: number[]) => {
    if (Math.abs(x) < MIDDLE) seen.middle = Math.min(seen.middle, ...ys);
    else seen.over = Math.max(seen.over, pageTop(eyes, x) - Math.min(...ys));
    seen.top = Math.min(seen.top, ...ys);
    seen.low = Math.max(seen.low, ...ys);
  };
  // A curve's control point counts as drawn: it is never lower or higher than the curve goes.
  const marks: Record<string, (...at: number[]) => void> = {
    moveTo: (x, y) => note(x, y),
    lineTo: (x, y) => note(x, y),
    quadraticCurveTo: (cx, cy, x, y) => note(Math.min(Math.abs(cx), Math.abs(x)), cy, y),
    bezierCurveTo: (ax, ay, bx, by, x, y) =>
      note(Math.min(Math.abs(ax), Math.abs(bx), Math.abs(x)), ay, by, y),
    arc: (x, y, r) => note(Math.max(0, Math.abs(x) - r), y - r, y + r),
    rect: (x, y, w, h) => note(Math.min(Math.abs(x), Math.abs(x + w)), y, y + h),
    roundRect: (x, y, w, h) => note(Math.min(Math.abs(x), Math.abs(x + w)), y, y + h),
    fillRect: (x, y, w, h) =>
      note(x < 0 && x + w > 0 ? 0 : Math.min(Math.abs(x), Math.abs(x + w)), y, y + h),
  };
  const g = new Proxy(
    {},
    {
      get:
        (_, name: string) =>
        (...at: number[]) => {
          calls.push([name, ...at]);
          marks[name]?.(...at);
        },
      set: (_, name: string, value) => {
        calls.push([name, value]);
        return true;
      },
    },
  );
  return { g: g as unknown as CanvasRenderingContext2D, seen, calls };
}

const paintFor = (eyes: number, dark = true): Paint => ({
  base: "#3b3b3f",
  shade: "#55555b",
  edge: "#7b7b83",
  dark,
  glow: "#5ec8ff",
  eyes,
});

/** The package's boxes are 100 square, the middle at 50. */
const FACES = TOY_SHAPES.map((shape) => outlineOf(shape).faceY - 50);

describe("the book a mascot reads", () => {
  test("nothing of it is drawn over the eyes or off the canvas, a turning leaf neither", () => {
    for (const eyes of FACES) {
      for (const turn of [FLAG, -FLAG]) {
        for (let play = 0; play <= 1.001; play += 0.025) {
          const { g, seen } = sketch();
          book(g, { prop: "book", out: 1, x: 0, y: 0, turn, play }, paintFor(eyes));
          // Over the middle, an eye looking down into the book ends some 15 units under its
          // middle: the book and a leaf going over the spine stay a few units under that.
          expect(seen.middle - eyes).toBeGreaterThanOrEqual(19);
          // Out at the sides, where no eye ever is, a leaf may rise higher, never to the eyes'
          // own height.
          expect(seen.top - eyes).toBeGreaterThanOrEqual(8.5);
          // The canvas ends 62 units under the middle of the body.
          expect(seen.low).toBeLessThanOrEqual(62);
        }
      }
    }
  });

  test("a leaf on its way stands clear of the pages long enough to be followed", () => {
    // In real time, with the reader's own spring: every leaf stands at least 7 units (3 px at
    // 42 px) over the pages' edge under it for 0.6 s or more.
    const rig = new ToyRig(0.41, FRONT);
    rig.keep(read);
    const tall: number[] = [];
    let turning = false;
    for (let at = 0; at < 45; at += 1 / 30) {
      rig.update(1 / 30);
      const t = (along(rig.held.play, rig.held.turn) - 0.05) / 0.8;
      const now = rig.held.out > 0.97 && t > 0 && t < 1;
      if (now && !turning) tall.push(0);
      turning = now;
      if (!now) continue;
      const { g, seen } = sketch();
      book(g, rig.held, paintFor(0));
      if (seen.over >= 7) tall.push((tall.pop() ?? 0) + 1);
    }
    expect(tall.length).toBeGreaterThanOrEqual(3);
    for (const frames of tall.slice(0, -1)) expect(frames).toBeGreaterThanOrEqual(18);
  });

  test("a leaf goes from its reader's right page to the left one: from our left to our right", () => {
    // Where the leaf is: the middle of the points drawn after the spine (the hands are arcs).
    const leafAt = (play: number, turn: number) => {
      const { g, calls } = sketch();
      book(g, { prop: "book", out: 1, x: 0, y: 0, turn, play }, paintFor(0));
      const all = calls as [string, ...number[]][];
      const leaf = all.slice(all.findIndex(([name]) => name === "roundRect"));
      const xs = leaf.filter(([name]) => name === "lineTo").map(([, x]) => x ?? 0);
      return xs.reduce((sum, x) => sum + x, 0) / xs.length;
    };
    for (const turn of [FLAG, -FLAG]) {
      const early = turn > 0 ? 0.25 : 0.75;
      expect(leafAt(early, turn)).toBeLessThan(-5);
      expect(leafAt(1 - early, turn)).toBeGreaterThan(5);
    }
  });

  test("no leaf turns while the book is still coming out", () => {
    const drawn = (held: Held) => {
      const { g, calls } = sketch();
      book(g, held, paintFor(0));
      return JSON.stringify(calls);
    };
    const coming = { prop: "book", out: 0.7, x: 0, y: 0, turn: FLAG, play: 0 } as const;
    expect(drawn({ ...coming, play: 0.5 })).toBe(drawn(coming));
    expect(drawn({ ...coming, out: 1, play: 0.5 })).not.toBe(drawn({ ...coming, out: 1 }));
  });

  test("with no leaf on its way, it is the same book whichever way the last one went", () => {
    const drawn = (turn: number, play: number) => {
      const { g, calls } = sketch();
      book(g, { prop: "book", out: 1, x: 0, y: 0, turn, play }, paintFor(0));
      return JSON.stringify(calls);
    };
    expect(drawn(FLAG, 0)).toBe(drawn(-FLAG, 1));
    expect(drawn(FLAG, 0)).toBe(drawn(FLAG, 1));
    // A leaf half way is more than the book alone.
    expect(drawn(FLAG, 0.5).length).toBeGreaterThan(drawn(FLAG, 0).length);
  });

  test("it has its own paper for each theme, and a turning leaf is whiter than it", () => {
    const fills = (dark: boolean, play: number) => {
      const { g, calls } = sketch();
      book(g, { prop: "book", out: 1, x: 0, y: 0, turn: FLAG, play }, paintFor(0, dark));
      return calls
        .filter((call) => (call as unknown[])[0] === "fillStyle")
        .map((c) => (c as unknown[])[1]);
    };
    // The paper is the fill set just before the pages' edge, the fourth one (after the ribbon and
    // the two covers).
    const [dark, light] = [fills(true, 0)[3], fills(false, 0)[3]];
    expect(dark).not.toBe(light);
    for (const isDark of [true, false]) {
      const leaf = fills(isDark, 0.2);
      expect(leaf).toContain("#ffffff");
      expect(fills(isDark, 0)[3]).not.toBe("#ffffff");
    }
  });
});

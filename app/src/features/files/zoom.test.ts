import { describe, expect, test } from "vitest";
import {
  between,
  clickScale,
  closest,
  sameView,
  settled,
  stretched,
  type View,
  WHOLE,
  zoomedAt,
} from "./zoom";

const picture = { width: 1600, height: 1200 };
const fitted = { width: 800, height: 600 };
const room = { width: 1000, height: 600 };

/** Where on the picture, from its middle and before any zoom, `point` is. */
const under = (view: View, point: { x: number; y: number }) => ({
  x: (point.x - view.x) / view.scale,
  y: (point.y - view.y) / view.scale,
});

describe("looking into a picture", () => {
  test("what is under the pointer stays under it", () => {
    const point = { x: 120, y: -80 };
    const from = { scale: 2, x: 40, y: 10 };
    const to = zoomedAt(from, point, 3.5);
    expect(to.scale).toBe(3.5);
    expect(under(to, point).x).toBeCloseTo(under(from, point).x);
    expect(under(to, point).y).toBeCloseTo(under(from, point).y);
  });

  test("a large picture goes closer than a small one, and both past their pixels", () => {
    expect(closest(picture, fitted)).toBe(4);
    expect(closest({ width: 8000, height: 6000 }, fitted)).toBe(20);
    expect(clickScale(picture, fitted)).toBe(2.5);
    expect(clickScale({ width: 8000, height: 6000 }, fitted)).toBe(10);
    // Before it has a size, as in a window still opening.
    expect(closest(picture, { width: 0, height: 0 })).toBe(4);
  });

  test("it settles with no edge inside the room, and in the middle where it fits", () => {
    expect(settled({ scale: 0.5, x: 90, y: 90 }, picture, fitted, room)).toEqual(WHOLE);
    // 1600 wide in a room of 1000: 300 each way. 1200 high in 600: 300 too.
    const far = settled({ scale: 2, x: 900, y: -900 }, picture, fitted, room);
    expect(far).toEqual({ scale: 2, x: 300, y: -300 });
    // 960 wide still fits across, not down.
    const some = settled({ scale: 1.2, x: 50, y: 50 }, picture, fitted, room);
    expect(some).toEqual({ scale: 1.2, x: 0, y: 50 });
    expect(settled({ scale: 9, x: 0, y: 0 }, picture, fitted, room).scale).toBe(4);
  });

  test("dragged past an edge it follows only a part of the way", () => {
    const at = stretched({ scale: 2, x: 400, y: 100 }, fitted, room);
    expect(at).toEqual({ scale: 2, x: 330, y: 100 });
    expect(stretched({ scale: 1, x: -100, y: 0 }, fitted, room).x).toBeCloseTo(-30);
  });

  test("the way there keeps the point it is about in place", () => {
    const point = { x: 200, y: 100 };
    const to = zoomedAt(WHOLE, point, 4);
    const half = between(WHOLE, to, 0.5);
    expect(half.scale).toBeCloseTo(2);
    expect(under(half, point).x).toBeCloseTo(200);
    expect(sameView(between(WHOLE, to, 1), to)).toBe(true);
    // A move without a zoom goes evenly.
    expect(between({ scale: 2, x: 0, y: 0 }, { scale: 2, x: 100, y: 0 }, 0.25).x).toBeCloseTo(25);
  });
});

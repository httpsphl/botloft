import { describe, expect, test } from "vitest";
import { OUTLINE } from "../mascotArt";
import { boxOf, piecesOf, polygons } from "./outline";

describe("the flame's outline as points", () => {
  const shapes = polygons(OUTLINE, 2);

  test("has the body and the drop of fire above it", () => {
    expect(shapes).toHaveLength(2);
    expect(piecesOf(OUTLINE)).toHaveLength(2);
    const [body, drop] = shapes.map((shape) => boxOf([shape]));
    // The body spans x 29 to 582 and y 133 to 742 in the artwork.
    expect(body?.x).toBeCloseTo(28.8, 0);
    expect((body?.x ?? 0) + (body?.w ?? 0)).toBeCloseTo(581.6, 0);
    expect(body?.y).toBeCloseTo(133.4, 0);
    // The flat base, walked a step at a time, lands within a unit of 741.
    expect(Math.abs((body?.y ?? 0) + (body?.h ?? 0) - 741)).toBeLessThan(1);
    expect(drop?.y).toBeCloseTo(71, 0);
  });

  test("walks the curves about a step apart", () => {
    const coarse = polygons(OUTLINE, 8);
    const fine = polygons(OUTLINE, 2);
    const count = (all: typeof fine) => all.reduce((sum, shape) => sum + shape.length, 0);
    expect(count(fine)).toBeGreaterThan(count(coarse) * 3);
  });
});

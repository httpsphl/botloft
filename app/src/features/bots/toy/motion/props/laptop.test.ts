import { describe, expect, test, vi } from "vitest";
import { outlineOf, TOY_SHAPES } from "../../toyLook";
import { drawHeld } from "../propArt";
import { lidFor } from "./laptop";
import { GROUND } from "./prop";

describe("the laptop a mascot works at", () => {
  test("its lid stays under the eyes of every shape, and never shrinks to a plate", () => {
    for (const shape of TOY_SHAPES) {
      // The package's boxes are 100 square, the middle at 50.
      const eyes = outlineOf(shape).faceY - 50;
      const { top, height, width, foot } = lidFor(eyes);
      // The eyes are some 13 units tall, and a nod with a look down takes them as much lower.
      expect(top - eyes).toBeGreaterThanOrEqual(20);
      // Only under the lowest faces is there less room, with the laptop as far in front as it goes.
      if (top - eyes < 21) expect(foot).toBe(GROUND + 13);
      expect(foot).toBeLessThanOrEqual(GROUND + 13);
      expect(height).toBeGreaterThanOrEqual(11);
      expect(width).toBeGreaterThanOrEqual(52);
    }
  });

  test("a low face moves it down and in front, never up", () => {
    const high = lidFor(-2);
    const low = lidFor(17);
    expect(low.top).toBeGreaterThan(high.top);
    expect(low.foot).toBeGreaterThan(high.foot);
    expect(high.foot).toBe(GROUND + 6);
  });

  test("nothing is drawn of a thing put away, or of no thing", () => {
    const g = { save: vi.fn() } as unknown as CanvasRenderingContext2D;
    const paint = { theme: "dark" as const, glow: "#5ec8ff", eyes: 0 };
    drawHeld(g, 42, 63, { prop: null, out: 1, x: 0, y: 0, turn: 0, play: 0 }, paint);
    drawHeld(g, 42, 63, { prop: "laptop", out: 0.005, x: 0, y: 0, turn: 0, play: 0 }, paint);
    expect(g.save).not.toHaveBeenCalled();
  });
});

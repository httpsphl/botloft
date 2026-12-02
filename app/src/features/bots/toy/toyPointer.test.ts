import { describe, expect, it } from "vitest";
import { pullOf } from "./toyPointer";

const box = new DOMRect(100, 100, 40, 40);

describe("the cursor's pull on a toy", () => {
  it("pulls fully on the toy, less further off, and not past three of its sizes", () => {
    expect(pullOf(box, 120, 124).strength).toBe(1);
    const near = pullOf(box, 120 + 80, 124);
    expect(near.strength).toBeCloseTo(0.5, 5);
    expect(near.x).toBeCloseTo(1, 5);
    expect(pullOf(box, 120 + 200, 124).strength).toBe(0);
  });

  it("points up and to the left of the head as the cursor is", () => {
    const pull = pullOf(box, 60, 40);
    expect(pull.x).toBeLessThan(0);
    expect(pull.y).toBeLessThan(0);
    expect(Math.hypot(pull.x, pull.y)).toBeCloseTo(1, 5);
  });
});

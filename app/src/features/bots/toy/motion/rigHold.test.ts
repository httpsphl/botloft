import { describe, expect, test } from "vitest";
import { ToyRig } from "./rig";
import type { Act } from "./stage";

const STEP = 1 / 30;

/** Steps `rig` for `seconds`, calling `each` after every step. */
function run(rig: ToyRig, seconds: number, each?: () => void): void {
  for (let at = 0; at < seconds; at += STEP) {
    rig.update(STEP);
    each?.();
  }
}

const withLens: Act = function* (stage) {
  stage.hold("lens");
  stage.aim({ propX: 20, propY: -6, propTurn: 10, propPlay: 1 });
  yield 9;
};

describe("the thing in a mascot's hand", () => {
  test("a thing put away stays where it was, and the next comes out where its script wants it", () => {
    const next: Act = function* (stage) {
      stage.hold("book");
      stage.aim({ propX: -3, propY: 2, propTurn: 0, propPlay: 0 });
      yield 9;
    };
    const rig = new ToyRig(0.3);
    rig.keep(withLens);
    // Out of nothing it is there from its first frame.
    run(rig, STEP);
    expect(rig.held).toMatchObject({ prop: "lens", x: 20, y: -6, turn: 10, play: 1 });
    run(rig, 2);
    rig.keep(next);
    let [leaving, out] = [0, 0];
    run(rig, 1.5, () => {
      const { held } = rig;
      if (held.prop === "lens") {
        expect(held).toMatchObject({ x: 20, y: -6, turn: 10, play: 1 });
        leaving += 1;
      } else {
        expect(held).toMatchObject({ prop: "book", x: -3, y: 2, turn: 0, play: 0 });
        out += 1;
      }
    });
    expect(leaving).toBeGreaterThan(3);
    expect(out).toBeGreaterThan(20);
  });

  test("sent home with a thing in hand, it puts it away where it was and then rests", () => {
    const rig = new ToyRig(0.3);
    rig.keep(withLens);
    run(rig, 2);
    rig.goHome();
    let leaving = 0;
    let gone = -1;
    run(rig, 3, () => {
      const { held } = rig;
      if (held.prop === "lens") {
        expect(held).toMatchObject({ x: 20, y: -6, turn: 10, play: 1 });
        expect(rig.rested).toBe(false);
        leaving += 1;
      } else if (gone < 0) {
        // Nothing comes next: its place is home at once, with nothing left to glide back.
        expect(held).toMatchObject({ prop: null, x: 0, y: 0, turn: 0, play: 0 });
        gone = leaving;
      }
    });
    expect(leaving).toBeGreaterThan(3);
    expect(gone).toBe(leaving);
    expect(rig.rested).toBe(true);
  });
});

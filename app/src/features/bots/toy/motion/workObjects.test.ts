import { describe, expect, test } from "vitest";
import { TIP } from "./props/objects";
import { ToyRig } from "./rig";
import { FRONT } from "./stage";
import { workObjects } from "./workObjects";

describe("a mascot working the desktop", () => {
  test("its cursor keeps off the face: up beside it only out past the eyes, across only under them", () => {
    // Stepped four times as fine as the app draws, so a crossing of a frame or two is caught.
    const STEP = 1 / 120;
    let [frames, upLeft, upRight] = [0, 0, 0];
    for (const seed of [0.07, 0.31, 0.58, 0.83]) {
      const rig = new ToyRig(seed, FRONT);
      rig.keep(workObjects("control"));
      for (let at = 0; at < 90; at += STEP) {
        rig.update(STEP);
        const { held } = rig;
        if (held.prop !== "cursor" || held.out < 0.5) continue;
        const [x, y] = [held.x + TIP.x, held.y + TIP.y];
        // The eyes, turned its way, reach some 30 units out, and the arrow trails 20 to our
        // right of its tip: over the face is anywhere between, higher than a look down goes.
        if (x > -47 && x < 33 && y < 16)
          expect.fail(
            `seed ${seed} at ${at.toFixed(2)} s: tip at ${x.toFixed(1)}, ${y.toFixed(1)}`,
          );
        frames += 1;
        if (y < 16 && x < 0) upLeft += 1;
        if (y < 16 && x > 0) upRight += 1;
      }
    }
    // It does go up beside the face, on either side of the body, and is not only kept low.
    expect(upLeft / frames).toBeGreaterThan(0.03);
    expect(upRight / frames).toBeGreaterThan(0.03);
  });
});

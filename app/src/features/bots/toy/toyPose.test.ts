import { describe, expect, test } from "vitest";
import { ToyRig } from "./motion/rig";
import { workLaptop } from "./motion/workLaptop";
import { ahead } from "./toyPose";

describe("a toy drawn without moving", () => {
  test("turned to a point, it looks there with its eyes open", () => {
    const rig = new ToyRig(0.4);
    rig.setPointer(0.4, -0.4, 1);
    ahead(rig);
    expect(rig.rested).toBe(true);
    expect(rig.pose.yaw).toBeGreaterThan(0.1);
    // Up at it: the head tips up, and the package's eyes go up the screen with a negative `lookY`.
    expect(rig.pose.pitch).toBeGreaterThan(0.05);
    expect(rig.pose.lookY).toBeLessThan(-1);
    expect(rig.pose.blinkL).toBe(0);
  });

  test("at work, it is shown working, never mid-blink", () => {
    for (const seed of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const rig = new ToyRig(seed);
      rig.keep(workLaptop("write"));
      ahead(rig, seed);
      expect(rig.held.prop).toBe("laptop");
      expect(rig.held.out).toBeGreaterThan(0.9);
      expect(rig.pose.blinkL).toBe(0);
    }
  });
});

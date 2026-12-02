import { describe, expect, test, vi } from "vitest";
import type { RestPose, Toy } from "./toyClock";
import { posed } from "./toyPose";

const REST: RestPose = { yaw: 0, y: 0, sx: 1, sy: 1, blinkL: 0, blinkR: 0, lookX: 0, lookY: 0 };

function rig(pose: RestPose) {
  return {
    state: "default",
    pose,
    update: vi.fn<(dt: number) => void>(),
    setTurn: vi.fn<(k: number) => void>(),
    setPointer: vi.fn<(x: number, y: number, strength: number) => void>(),
    setJump: vi.fn<(jump: { every: number }) => void>(),
  } satisfies Toy["sim"];
}

describe("a toy held in a pose", () => {
  test("turns to its point with no turn and no jump, stepped ahead before it is drawn", () => {
    const sim = rig({ ...REST, yaw: 0.3, lookX: 3.5 });
    posed(sim, 0.8, -0.2);
    expect(sim.setTurn).toHaveBeenCalledWith(0);
    expect(sim.setJump).toHaveBeenCalledWith({ every: 0 });
    expect(sim.setPointer).toHaveBeenCalledWith(0.8, -0.2, 1);
    // Turned to the point with its eyes open: done after the least steps.
    expect(sim.update).toHaveBeenCalledTimes(21);
  });

  test("never stops mid-blink, and gives up after a few seconds", () => {
    const sim = rig({ ...REST, blinkL: 1, blinkR: 1 });
    posed(sim, 0, 0);
    expect(sim.update).toHaveBeenCalledTimes(120);
  });
});

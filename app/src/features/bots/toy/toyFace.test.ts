import { describe, expect, it } from "vitest";
import { type FacePose, withFace } from "./toyFace";

const OPEN: FacePose & { w: [number, number, number] } = {
  eyeOpen: 1,
  blinkL: 0,
  blinkR: 0,
  lookX: 1.2,
  lookY: 0.4,
  y: 0,
  w: [1, 0, 0],
};

describe("the toy's face", () => {
  it("leaves the pose alone without a face, and never changes the rig's own", () => {
    const pose = { ...OPEN };
    expect(withFace(pose, null, false, 0)).toEqual(OPEN);
    withFace(pose, "focus", true, 0);
    expect(pose).toEqual(OPEN);
  });

  it("looks down at its work with the eyes half shut when it focuses", () => {
    const focused = withFace(OPEN, "focus", false, 0);
    expect(focused.eyeOpen).toBeLessThan(0.8);
    expect(focused.lookY).toBeLessThan(0);
    expect(Math.abs(focused.lookX)).toBeLessThan(Math.abs(OPEN.lookX));
  });

  it("hangs its lids when sleepy or tired, and keeps shut eyes shut", () => {
    expect(withFace(OPEN, "sleepy", false, 0).eyeOpen).toBeLessThan(0.5);
    expect(withFace(OPEN, null, true, 0).eyeOpen).toBeLessThan(0.6);
    const asleep = { ...OPEN, eyeOpen: 0 };
    expect(withFace(asleep, "sleepy", true, 0).eyeOpen).toBe(0);
    expect(withFace(asleep, "surprised", false, 0).eyeOpen).toBe(0);
  });

  it("darts its eyes from side to side when worried", () => {
    const left = withFace(OPEN, "worried", false, 525);
    const right = withFace(OPEN, "worried", false, 175);
    expect(left.lookX).toBeLessThan(-3);
    expect(right.lookX).toBeGreaterThan(3);
  });

  it("opens its eyes wide, unblinking, when surprised", () => {
    const blinking = { ...OPEN, eyeOpen: 0.8, blinkL: 0.6, blinkR: 0.6 };
    const surprised = withFace(blinking, "surprised", false, 0);
    expect([surprised.eyeOpen, surprised.blinkL, surprised.blinkR]).toEqual([1, 0, 0]);
    expect(surprised.y).toBeLessThan(0);
  });
});

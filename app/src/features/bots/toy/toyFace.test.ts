import { describe, expect, it } from "vitest";
import { type FacePose, withFace } from "./toyFace";

const OPEN: FacePose & { w: [number, number, number] } = {
  eyeOpen: 1,
  lookX: 1.2,
  lookY: 0.4,
  w: [1, 0, 0],
};

describe("the toy's face", () => {
  it("leaves the pose alone without a face, and when it only focuses", () => {
    expect(withFace(OPEN, null, 0)).toBe(OPEN);
    // At work its eyes are on it already.
    expect(withFace(OPEN, "focus", 0)).toBe(OPEN);
  });

  it("hangs its lids when sleepy, on a copy, and keeps shut eyes shut", () => {
    const pose = { ...OPEN };
    expect(withFace(pose, "sleepy", 0).eyeOpen).toBeLessThan(0.5);
    expect(pose).toEqual(OPEN);
    expect(withFace({ ...OPEN, eyeOpen: 0 }, "sleepy", 0).eyeOpen).toBe(0);
  });

  it("darts its eyes from side to side when worried", () => {
    expect(withFace(OPEN, "worried", 525).lookX).toBeLessThan(-3);
    expect(withFace(OPEN, "worried", 175).lookX).toBeGreaterThan(3);
  });
});

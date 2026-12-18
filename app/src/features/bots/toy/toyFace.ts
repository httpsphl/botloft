// The toy's face on top of its mood (spec 15.3, 44.4). The package draws
// its own eyes, and their shape cannot change, so the faces that are not
// part of a move come through the rig's pose, adjusted before each draw:
// worried, its eyes dart from side to side (and the body shakes once, in
// toy.css); sleepy, its lids hang heavy. A focused look needs nothing
// here: at work the eyes are already on it (motion/).

import type { Face } from "../mascotLook";

/** The parts of the rig's pose a face changes. */
export interface FacePose {
  /** 0 shut to 1 open, before blinks. */
  eyeOpen: number;
  /** Where the eyes look, as the package draws them: a positive `lookY` is down the screen. */
  lookX: number;
  lookY: number;
}

/** One round of a worried look, from one side to the other and back. */
const DART_MS = 700;

/** `pose` with `face` on it: a copy, so the rig keeps moving from its own pose. */
export function withFace<P extends FacePose>(pose: P, face: Face | null, now: number): P {
  if (face === "sleepy") return { ...pose, eyeOpen: Math.min(pose.eyeOpen, 0.45) };
  if (face === "worried") {
    return { ...pose, lookX: 3.2 * Math.sin((now / DART_MS) * Math.PI * 2), lookY: 0.8 };
  }
  return pose;
}

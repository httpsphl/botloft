// The toy's face on top of its mood (spec 15.3, 44.4). The package draws
// its own eyes, and their shape cannot change, so the flame's faces come
// back through the rig's pose, adjusted before each draw: how open the
// eyes are and where they look. Focused, it looks down at its work with the
// eyes half shut; worried, its eyes dart from side to side (and the body
// shakes once, in toy.css); sleepy, and tired too, its lids hang heavy;
// surprised, as it wakes, its eyes open wide.

import type { Face } from "../mascotLook";

/** A face the toy makes: the flame's three, and a surprise when it wakes. */
export type ToyFace = Face | "surprised";

/** The parts of the rig's pose a face changes. */
export interface FacePose {
  /** 0 shut to 1 open, before blinks. */
  eyeOpen: number;
  blinkL: number;
  blinkR: number;
  /** Where the eyes look; positive `lookY` is up, as the head's pitch. */
  lookX: number;
  lookY: number;
  /** Up and down, in the design box's units; negative is up. */
  y: number;
}

/** One round of a worried look, from one side to the other and back. */
const DART_MS = 700;

/**
 * `pose` with `face` on it, and heavy lids when the toy is `tired`: a copy,
 * so the rig keeps moving from its own pose. A toy with its eyes shut keeps
 * them shut.
 */
export function withFace<P extends FacePose>(
  pose: P,
  face: ToyFace | null,
  tired: boolean,
  now: number,
): P {
  const out = { ...pose };
  if (tired) out.eyeOpen = Math.min(out.eyeOpen, 0.55);
  switch (face) {
    case "focus":
      out.eyeOpen = Math.min(out.eyeOpen, 0.66);
      out.lookX *= 0.3;
      // The package turns the gaze fully down at about -7.
      out.lookY = -6.5;
      break;
    case "sleepy":
      out.eyeOpen = Math.min(out.eyeOpen, 0.45);
      break;
    case "worried":
      out.lookX = 3.2 * Math.sin((now / DART_MS) * Math.PI * 2);
      out.lookY = 0.8;
      break;
    case "surprised":
      if (out.eyeOpen > 0.2) {
        out.eyeOpen = 1;
        out.blinkL = 0;
        out.blinkR = 0;
        out.lookX = 0;
        out.lookY = 1.5;
        out.y -= 2;
      }
      break;
    default:
      break;
  }
  return out;
}

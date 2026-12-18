// A mascot's jump (rig.ts): a crouch, the time in the air and the landing,
// as what the rig adds to its pose on the way. The crouch and the stretch
// belong to the jump, so a hop reads the same however the springs stand.

import { clamp, mix, smooth } from "./spring";
import type { Hop } from "./stage";

export interface Flight extends Required<Hop> {
  /** Seconds since the crouch began. */
  at: number;
}

/** What a jump adds to the pose. */
export interface Lift {
  y: number;
  squash: number;
  spin: number;
  lean: number;
}

const NONE: Lift = { y: 0, squash: 0, spin: 0, lean: 0 };
/** How much taller it is as it leaves the ground and as it lands. */
const STRETCH = 0.1;

/** The jump `hop` asks for, at its start. */
export function takeOff({
  height,
  air,
  crouch = 0.17,
  depth,
  spin = 0,
  flip = 0,
  lean = 0,
  land = 1,
}: Hop): Flight {
  return {
    height,
    air: air ?? 0.092 * Math.sqrt(height),
    crouch,
    depth: depth ?? clamp(0.07 + height * 0.0035, 0.08, 0.18),
    spin,
    flip,
    lean,
    land,
    at: 0,
  };
}

/** What `flight` adds to the pose where it is now; nothing on the ground. */
export function liftOf(flight: Flight | null): Lift {
  if (!flight) return NONE;
  if (flight.at < flight.crouch) {
    const k = flight.at / flight.crouch;
    // Sinks over most of the crouch, then springs up into the stretch.
    const squash =
      k < 0.72
        ? flight.depth * smooth(k / 0.72)
        : mix(flight.depth, -STRETCH, smooth((k - 0.72) / 0.28));
    return { y: 0, squash, spin: 0, lean: 0 };
  }
  const k = clamp((flight.at - flight.crouch) / flight.air, 0, 1);
  const up = 4 * k * (1 - k);
  return {
    y: -flight.height * up,
    squash: -STRETCH * Math.abs(1 - 2 * k),
    spin: flight.spin * 360 * smooth(k),
    lean: flight.lean * Math.sin(Math.PI * k) + flight.flip * 360 * smooth(k),
  };
}

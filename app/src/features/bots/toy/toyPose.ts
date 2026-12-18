// A toy drawn without moving (spec 44.4): its rig is stepped ahead, before
// any drawing, until it stands in its pose. At rest for most; at its work
// for one that works, so a still picture of it shows it working; turned to
// a point, as in Botloft's own mark, for one that looks there. Never caught
// with its eyes half shut in a blink.

import type { ToyRig } from "./motion/rig";

/** One step, in seconds, as the clock steps a moving toy. */
const STEP = 1 / 30;
/** At least this many steps, and never more than that. */
const LEAST = 24;
const MOST = 180;

/** Steps `rig` into its pose, and `more` seconds on for one that works. */
export function ahead(rig: ToyRig, more = 0): void {
  const least = LEAST + Math.round(more / STEP);
  for (let step = 0; step < MOST; step++) {
    rig.update(STEP);
    if (step >= least && (rig.rested || (rig.busy && !rig.blinking))) return;
  }
}

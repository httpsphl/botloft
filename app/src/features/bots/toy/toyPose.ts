// A still toy held in a pose (spec 44): its head and eyes turned to a
// point, as in Botloft's own mark, where the crew's agents look at their
// chief. The rig is stepped ahead before it is first drawn, with no turn
// and no jump, until it has turned to the point with its eyes open, so the
// picture never catches it mid-blink.

import { atRest, type Toy } from "./toyClock";

/** At least this many steps, and never more than that. */
const LEAST = 20;
const MOST = 120;
/** One step, in seconds, as the clock steps a moving toy. */
const STEP = 1 / 30;

/** Turns `sim` to look at (`x`, `y`), -1 to 1 across its head, before any drawing. */
export function posed(sim: Toy["sim"], x: number, y: number): void {
  sim.setTurn(0);
  sim.setJump({ every: 0 });
  sim.setPointer(x, y, 1);
  for (let step = 0; step < MOST; step++) {
    sim.update(STEP);
    if (step >= LEAST && atRest(sim.pose, true)) break;
  }
}

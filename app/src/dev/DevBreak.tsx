// Dev only: `?broken=window|area|screen|panel` in the preview makes that
// part of the app break while drawn, so its crash screen and its report box
// can be looked at (spec 15.3, 52.4). Placed inside each boundary behind
// `import.meta.env.DEV`, which the production build drops with this file.
// It breaks until the boundary has caught it once, so Try again then draws
// the part. The `panel` breaks when an agent's panel is opened.

import { onCrash } from "../ui/crash";

export type BrokenLayer = "window" | "area" | "screen" | "panel";

class Broken extends Error {
  readonly layer: BrokenLayer;
  constructor(layer: BrokenLayer) {
    super(`Preview: the ${layer} was made to break (?broken=${layer})`);
    this.name = "Broken";
    this.layer = layer;
  }
}

/** The layers a boundary has caught already: they are drawn fine from then on. */
const caught = new Set<BrokenLayer>();
let listening = false;

// The listener joins at the first draw, not when the file loads, so a
// production build with no use of this file has nothing left of it.
export function DevBreak({ layer }: { layer: BrokenLayer }) {
  if (!listening) {
    listening = true;
    onCrash((error) => {
      if (error instanceof Broken) {
        caught.add(error.layer);
      }
    });
  }
  if (!caught.has(layer) && new URLSearchParams(window.location.search).get("broken") === layer) {
    throw new Broken(layer);
  }
  return null;
}

// Draws what a mascot holds over it (rig.ts), with flat fills and a lit
// edge, as its own finish. Each thing's drawing is in props/.

import { laptop } from "./props/laptop";
import { OBJECTS } from "./props/objects";
import { type Draw, GROUND } from "./props/prop";
import type { Held, Prop } from "./stage";

/** The package draws the body this far under the middle of its box. */
const RISE = 0.1;

const DRAWINGS: Partial<Record<Prop, Draw>> = { ...OBJECTS, laptop };

/** Draws what a mascot of `size` holds on its canvas, `span` wide. */
export function drawHeld(
  g: CanvasRenderingContext2D,
  size: number,
  span: number,
  held: Held,
  { theme, glow, eyes }: { theme: "dark" | "light"; glow: string; eyes: number },
): void {
  const draw = held.prop ? DRAWINGS[held.prop] : undefined;
  if (!draw || held.out <= 0.01) return;
  const unit = size / 100;
  g.save();
  g.translate(span / 2, span / 2 + size * RISE);
  g.scale(unit, unit);
  // It comes out of the ground; the laptop opens on its hinge instead.
  g.translate(held.x, held.y + GROUND);
  g.rotate((held.turn * Math.PI) / 180);
  g.scale(held.prop === "laptop" ? 1 : Math.min(1, 0.6 + 0.4 * held.out), held.out);
  g.translate(0, -GROUND);
  g.globalAlpha = Math.min(1, held.out * 1.6);
  draw(
    g,
    held,
    theme === "dark"
      ? { base: "#3b3b3f", shade: "#55555b", edge: "#7b7b83", dark: true, glow, eyes }
      : { base: "#d4d4d8", shade: "#b4b4ba", edge: "#f7f7f8", dark: false, glow, eyes },
  );
  g.restore();
}

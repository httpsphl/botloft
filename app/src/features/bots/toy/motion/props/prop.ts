// What the drawings of the things a mascot holds share: where the ground
// is and the paints they use. They draw in the body's units: 100 is the
// mascot's box and (0, 0) the middle of its body.

import type { Held } from "../stage";

/** Where the mascot's feet are, in units under the middle of its body. */
export const GROUND = 40;

export interface Paint {
  /** The thing's own body, its darker and its lighter side. */
  base: string;
  shade: string;
  edge: string;
  /** The agent's color, for its light. */
  glow: string;
  /** How far under the middle of the body the mascot's eyes are: some shapes have a low face. */
  eyes: number;
}

export type Draw = (g: CanvasRenderingContext2D, held: Held, paint: Paint) => void;

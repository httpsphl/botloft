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
  /** True in the dark theme, for the tones a thing takes of its own (its paper, say). */
  dark: boolean;
  /** The agent's color, for its light. */
  glow: string;
  /** How far under the middle of the body the mascot's eyes are: some shapes have a low face. */
  eyes: number;
}

export type Draw = (g: CanvasRenderingContext2D, held: Held, paint: Paint) => void;

/** Paper: pale in the dark theme, white in the light one. */
export const paperOf = (paint: Paint): string => (paint.dark ? "#d6d6dc" : "#ffffff");

/**
 * A move that never runs back (a page turns, a click rings out): `play` runs
 * from 0 to 1 one time and from 1 to 0 the next, and the sign of a turn too
 * small to see, `FLAG` or `-FLAG` degrees, says which way it runs this time.
 */
export const FLAG = 0.4;
/** How far along such a move is. */
export const along = (play: number, turn: number): number => (turn < 0 ? 1 - play : play);

/** A small round hand in the agent's color, with a darker rim. */
export function hand(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  paint: Paint,
  r = 4.2,
): void {
  g.fillStyle = paint.glow;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.28)";
  g.lineWidth = 1.1;
  g.stroke();
}

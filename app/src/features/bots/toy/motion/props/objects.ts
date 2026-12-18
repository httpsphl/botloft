// The things a mascot works with besides its laptop (propArt.ts draws them):
// a lens to search, a book to read (book.ts) and a cursor to work the desktop.
// The lens and the book are held by small hands in the agent's color, and
// none of the three stays over the eyes: the lens rests by the cheek and its
// glass is clear, the book is under the face, the cursor keeps to the sides
// and below.

import { clamp } from "../spring";
import type { Prop } from "../stage";
import { book } from "./book";
import { along, type Draw, hand, paperOf } from "./prop";

const TAU = Math.PI * 2;

function rod(
  g: CanvasRenderingContext2D,
  from: [number, number],
  to: [number, number],
  width: number,
  color: string,
): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(...from);
  g.lineTo(...to);
  g.stroke();
}

/** Draws with this much of the alpha it has. */
function faint(g: CanvasRenderingContext2D, k: number, draw: () => void): void {
  g.save();
  g.globalAlpha *= k;
  draw();
  g.restore();
}

/** The lens's glass at rest: by the left cheek, under the eye. The script brings it across. */
export const LENS = { x: -31, below: 17, r: 11 };

/**
 * A lens on a short handle, its glass almost clear so an eye behind it still
 * reads; `play` slides a glint across it.
 */
const lens: Draw = (g, { play }, paint) => {
  const { r } = LENS;
  const cx = LENS.x;
  const cy = paint.eyes + LENS.below;
  const angle = Math.PI * 0.3;
  const start: [number, number] = [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
  const end: [number, number] = [cx + Math.cos(angle) * (r + 15), cy + Math.sin(angle) * (r + 15)];
  rod(g, start, end, 5.4, paint.shade);
  rod(g, start, end, 3.2, paint.base);
  hand(g, end[0] + 1, end[1] + 1, paint);
  faint(g, 0.1, () => {
    g.fillStyle = paperOf(paint);
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
  });
  if (play > 0.02 && play < 0.98) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r - 1, 0, TAU);
    g.clip();
    faint(g, 0.55 * Math.sin(Math.PI * play), () => {
      g.fillStyle = paint.edge;
      g.translate(cx, cy);
      g.rotate(-0.6);
      g.fillRect(-28 + play * 56 - 2.5, -20, 4, 40);
    });
    g.restore();
  }
  // The rim with a darker edge, so it holds on a pale page too.
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.strokeStyle = paint.shade;
  g.lineWidth = 4.6;
  g.stroke();
  g.strokeStyle = paint.base;
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = paint.edge;
  g.lineWidth = 1.1;
  g.beginPath();
  g.arc(cx, cy, r - 1.3, Math.PI * 1.05, Math.PI * 1.55);
  g.stroke();
};

/** Where the cursor's tip is, from its own place. */
export const TIP = { x: -3, y: 8 };

/** The canvas ends this far under the middle of the body. */
const CANVAS = 62;
/** From the arrow's tip to the end of its tail, its outline with it, at size 1. */
const ARROW = 27.4;

/** An arrow cursor; `play` (one way, see `along`) is a ripple from a click. */
const cursor: Draw = (g, { play, turn, y }, paint) => {
  const t = along(play, turn);
  // Its ground is as far under the eyes as on a round face: under a low face all of it is
  // lower, down to where its tail would leave the canvas, and under the lowest (the flame) the
  // arrow is also a little smaller, to fit lower still. Down at that floor a press no longer
  // takes the arrow down: the ripple and the body's dip tell it.
  const size = 1.15 - 0.2 * clamp((paint.eyes - 12) / 5, 0, 1);
  const floor = CANVAS - TIP.y - ARROW * size;
  g.translate(0, clamp(floor - y, 0, Math.max(0, paint.eyes)));
  if (t > 0.03 && t < 0.97) {
    // A ripple on the desk, wider than tall, that fades as it grows: it is gone before it could
    // reach the eyes over it.
    faint(g, 1 - t, () => {
      g.beginPath();
      g.ellipse(TIP.x, TIP.y, 4 + t * 9, 2.4 + t * 4.4, 0, 0, TAU);
      g.strokeStyle = paint.base;
      g.lineWidth = 4;
      g.stroke();
      g.strokeStyle = paperOf(paint);
      g.lineWidth = 2;
      g.stroke();
    });
  }
  // It shrinks a little under the press.
  const pressed = t > 0.03 && t < 0.5 ? size - 0.08 : size;
  g.save();
  g.translate(TIP.x, TIP.y);
  g.scale(pressed, pressed);
  const arrow = new Path2D("M0 0 L0 22 L5.6 17 L9.4 25.6 L13.2 24 L9.4 15.6 L17 15.4 Z");
  g.lineJoin = "round";
  g.strokeStyle = paint.base;
  g.lineWidth = 3.4;
  g.stroke(arrow);
  g.fillStyle = paperOf(paint);
  g.fill(arrow);
  g.restore();
};

export const OBJECTS: Partial<Record<Prop, Draw>> = { lens, book, cursor };

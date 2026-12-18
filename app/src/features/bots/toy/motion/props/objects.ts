// The things a mascot works with besides its laptop (propArt.ts draws them):
// a lens to search, a book to read and a cursor to work the desktop. Each is
// held by small hands in the agent's color, and none of them stays over the
// eyes: the lens rests by the cheek and its glass is clear, the book is under
// the face, the cursor keeps to the sides and below.
//
// The book's page and the cursor's click run `play` one way and then the
// other, so a page never turns back: the sign of a turn too small to see
// (`turn`, under a degree) says which way `play` runs this time.

import type { Prop } from "../stage";
import { type Draw, GROUND, type Paint } from "./prop";

const TAU = Math.PI * 2;

/** True for the dark theme's paints: the things take a pale or a white paper from it. */
const isDark = (paint: Paint): boolean => Number.parseInt(paint.base.slice(1, 3), 16) < 0x80;
const paperOf = (paint: Paint): string => (isDark(paint) ? "#d6d6dc" : "#ffffff");
/** The book's size, and the room between the middle of the eyes and its top, for the eyes and a look down. */
const BOOK = { w: 21, h: 21, clear: 18 };
/** Where the book's top is: on the ground a little in front, lower under a low face, but never far off. */
const bookTop = (paint: Paint): number =>
  Math.min(Math.max(paint.eyes + BOOK.clear, GROUND + 5 - BOOK.h), 32);
const inkOf = (paint: Paint): string => (isDark(paint) ? "#8c8c95" : "#a3a3ab");

/** How far along a one-way move is: `play` itself, or the other way round when `turn` is negative. */
export const along = (play: number, turn: number): number => (turn < 0 ? 1 - play : play);

/** A small round hand with a darker rim. */
function hand(g: CanvasRenderingContext2D, x: number, y: number, paint: Paint, r = 4.2): void {
  g.fillStyle = paint.glow;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.28)";
  g.lineWidth = 1.1;
  g.stroke();
}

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

/** The lines of a page, from the spine out to `side` (-1 left, 1 right), squeezed by `k`. */
function lines(g: CanvasRenderingContext2D, side: number, top: number, w: number, k = 1, lift = 0) {
  for (let i = 0; i < 5; i++) {
    const len = (i === 4 ? 0.55 : 1 - ((i * 7) % 3) * 0.06) * (w - 8);
    const y = top + 4.6 + i * 3.8 - lift * (1 - i / 6);
    g.beginPath();
    g.moveTo(side * 4.5 * k, y);
    g.lineTo(side * (4.5 + len) * k, y);
    g.stroke();
  }
}

/** An open book under the face; `play` (one way, see `along`) turns a page from right to left. */
const book: Draw = (g, { play, turn }, paint) => {
  const { w, h } = BOOK;
  const top = bookTop(paint);
  const paper = paperOf(paint);
  const ink = inkOf(paint);
  g.fillStyle = paint.base;
  g.beginPath();
  g.roundRect(-w - 3, top - 2, 2 * w + 6, h + 5, 3);
  g.fill();
  g.fillStyle = paper;
  g.beginPath();
  g.roundRect(-w, top, w, h, [2, 0, 0, 2]);
  g.fill();
  g.beginPath();
  g.roundRect(0, top, w, h, [0, 2, 2, 0]);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.5;
  g.lineCap = "round";
  lines(g, -1, top, w);
  lines(g, 1, top, w);
  g.fillStyle = paint.shade;
  g.fillRect(-0.7, top, 1.4, h);
  // The turning page: it lifts off the right, stands up as a curve over the
  // spine and lies down on the left, its lines going with it.
  // It is down on the left before `play` ends, so the slow end of its spring does not drag.
  const t = (along(play, turn) - 0.04) / 0.84;
  if (t > 0 && t < 1) {
    const a = t * Math.PI;
    const k = Math.cos(a);
    const x = k * w;
    const lift = Math.sin(a) * 6;
    const page = new Path2D();
    page.moveTo(0, top);
    page.quadraticCurveTo(x * 0.55, top - lift * 1.3, x, top - lift);
    page.lineTo(x, top + h - lift * 0.35);
    page.quadraticCurveTo(x * 0.55, top + h - lift * 0.2, 0, top + h);
    page.closePath();
    // Its shadow on the page under it.
    faint(g, 0.16 * Math.sin(a), () => {
      g.fillStyle = "#000000";
      g.fillRect(k > 0 ? 0 : -w, top, w, h);
    });
    g.fillStyle = paper;
    g.fill(page);
    if (k < 0) {
      faint(g, 0.22, () => {
        g.fillStyle = paint.shade;
        g.fill(page);
      });
    }
    g.strokeStyle = ink;
    g.lineWidth = 1.3;
    if (Math.abs(k) > 0.3) lines(g, Math.sign(k), top, w, Math.abs(k), lift);
    g.strokeStyle = paint.shade;
    g.lineWidth = 0.8;
    g.stroke(page);
  }
  hand(g, -w - 2, top + h - 4, paint);
  hand(g, w + 2, top + h - 4, paint);
};

/** Where the cursor's tip is, from its own place. */
export const TIP = { x: -3, y: 8 };

/** An arrow cursor; `play` (one way, see `along`) is a ring from a click. */
const cursor: Draw = (g, { play, turn }, paint) => {
  const t = along(play, turn);
  // Under a low face its whole ground is lower, so it still passes below the eyes.
  g.translate(0, Math.max(0, paint.eyes - 5));
  if (t > 0.03 && t < 0.97) {
    faint(g, 1 - t * t, () => {
      g.beginPath();
      g.arc(TIP.x, TIP.y, 4 + t * 16, 0, TAU);
      g.strokeStyle = paint.base;
      g.lineWidth = 4;
      g.stroke();
      g.strokeStyle = paperOf(paint);
      g.lineWidth = 2;
      g.stroke();
    });
  }
  // It shrinks a little under the press.
  const size = t > 0.03 && t < 0.5 ? 1.07 : 1.15;
  g.save();
  g.translate(TIP.x, TIP.y);
  g.scale(size, size);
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

// The book a mascot reads (propArt.ts draws it), held open in both hands and
// turned to its reader: we see its back, two covers that meet at the spine
// like a roof, and the pale edge of its pages along the top. The eyes read
// over the spine, in pages we never see, so nothing of it is ever over them.
// Its reader faces us: the page on its right is on our left, and a leaf turns
// from there over the spine to our right.

import { clamp, mix } from "../spring";
import { along, type Draw, hand } from "./prop";

/** Half its width, how far its sides drop from the spine, the pages' edge and a cover's height. */
const SHAPE = { hw: 35, drop: 6, pages: 7, cover: 15 };
/** How far under the middle of the eyes the spine's top is: room for a look down and a nod. */
const UNDER = 20.5;
/** A face with its eyes high on the body has room to spare: its book sits this much lower. */
const HIGH_FACE = 1;
/** A low face (the flame, the drop) looks down nearer its chin: the book sits this much lower. */
const LOW_FACE = 2;
/** The canvas ends here, a little under the mascot's feet: nothing may be drawn lower. */
const CANVAS = 62;
/** The line the covers' lower edge aims to stay above when their height is worked out. */
const LOW = 60;
/** How near the middle of the eyes a turning leaf may rise: over the middle, and out at the sides. */
const CLEAR = { middle: 19.5, side: 9, from: 24, to: 31 };
/** How high a leaf's free edge stands over the pages as it turns, where the eyes let it. */
const RISE = 16;
/** How long a leaf lingers out at the sides, where it can stand tall, before it crosses (0 to 1). */
const LINGER = 0.6;

/** Where the book is under a face whose eyes are `eyes` under the middle of the body. */
export function bookFor(eyes: number): { apex: number; deep: number } {
  const apex =
    eyes + UNDER + HIGH_FACE * clamp((8 - eyes) / 4, 0, 1) + LOW_FACE * clamp((eyes - 8) / 4, 0, 1);
  // Low faces leave less room: the covers get shorter, so the book never leaves the canvas.
  const room = LOW - apex - SHAPE.drop - SHAPE.pages;
  return { apex, deep: clamp(room, 9, SHAPE.cover) };
}

/** The top of the pages' edge at `x`, as y: highest at the spine, falling to the sides. */
export function pageTop(eyes: number, x: number): number {
  return bookFor(eyes).apex + SHAPE.drop * (Math.abs(x) / SHAPE.hw) ** 1.1;
}

/** The highest a turning leaf may reach at `x`, as y: the eyes are over the middle only. */
export function leafRoof(eyes: number, x: number): number {
  const out = clamp((Math.abs(x) - CLEAR.from) / (CLEAR.to - CLEAR.from), 0, 1);
  return eyes + mix(CLEAR.middle, CLEAR.side, out);
}

type Edge = (x: number) => number;

/** Traces what lies between two edges from x `a` to x `b`, for a fill or a stroke. */
function band(g: CanvasRenderingContext2D, a: number, b: number, top: Edge, low: Edge, sides = 12) {
  g.beginPath();
  for (let i = 0; i <= sides; i++) g.lineTo(mix(a, b, i / sides), top(mix(a, b, i / sides)));
  for (let i = sides; i >= 0; i--) g.lineTo(mix(a, b, i / sides), low(mix(a, b, i / sides)));
  g.closePath();
}

/**
 * Its own tones: covers a shade apart (so the fold reads), the spine a shade over them (a ridge
 * that catches the light; a dark line would read as the gutter of open pages), the paper and its
 * stack, a thin line round the pale parts, and a leaf a little whiter than the paper so a turning
 * one shows at 42 px.
 */
const DARK_TONES = Object.freeze({
  left: "#80808a",
  right: "#6c6c76",
  spine: "#9a9aa4",
  paper: "#dedee4",
  stack: "#a2a2ac",
  line: "#7c7c86",
  leaf: "#ffffff",
  shaded: "#d0d0d8",
});
const LIGHT_TONES = Object.freeze({
  left: "#686871",
  right: "#55555e",
  spine: "#7c7c86",
  paper: "#f4f4f7",
  stack: "#c4c4cc",
  line: "#a2a2aa",
  leaf: "#ffffff",
  shaded: "#e2e2e8",
});

/** The book from behind; `play` (one way, see `along`) turns a leaf over the spine. */
export const book: Draw = (g, { out, play, turn }, paint) => {
  const { hw, drop, pages } = SHAPE;
  const tone = paint.dark ? DARK_TONES : LIGHT_TONES;
  const { apex, deep } = bookFor(paint.eyes);
  const edge: Edge = (x) => apex + drop * (Math.abs(x) / hw) ** 1.1;
  const lid: Edge = (x) => edge(x) + pages;
  const base: Edge = (x) => edge(x) + pages + deep;

  // The leaf turning: hinged at the spine, it lifts at the free edge and stands a moment, crosses
  // over the spine and lands on the other side. Over the middle it has to stay low, under the eyes,
  // so it lingers out at the sides, where it may stand tall, and crosses quickly. It is down before
  // `play` ends, so the slow end of its spring does not drag. Only a book all the way out shows
  // one: a leaf caught in the air when the book is put away goes at once, not with the covers.
  const t = (along(play, turn) - 0.05) / 0.8;
  const flying = out > 0.97 && t > 0 && t < 1;
  const a = flying ? Math.PI * (t - (LINGER * Math.sin(2 * Math.PI * t)) / (2 * Math.PI)) : 0;

  // The ribbon hangs from under the spine in the agent's color, a V cut at its end; it swings a
  // little as a leaf goes over.
  const from = base(0) - 1.5;
  const tail = Math.min(12, CANVAS - from);
  const swing = 2.2 * Math.sin(a);
  g.fillStyle = paint.glow;
  g.beginPath();
  g.moveTo(-1.9, from);
  g.lineTo(1.9, from);
  g.lineTo(1.9 + swing, from + tail);
  g.lineTo(swing, from + tail - 3);
  g.lineTo(-1.9 + swing, from + tail);
  g.closePath();
  g.fill();

  // The covers, a shade apart, their corners rounded by a stroke of their own tone.
  g.lineJoin = "round";
  g.lineWidth = 2;
  g.fillStyle = g.strokeStyle = tone.left;
  band(g, 0, -hw, lid, base, 6);
  g.fill();
  g.stroke();
  g.fillStyle = g.strokeStyle = tone.right;
  band(g, 0, hw, lid, base, 6);
  g.fill();
  g.stroke();
  // The pages' edge: a pale top over a grayer stack, with a thin line round it.
  g.fillStyle = tone.paper;
  g.strokeStyle = tone.line;
  g.lineWidth = 0.9;
  band(g, -hw, hw, edge, lid);
  g.stroke();
  g.fill();
  g.fillStyle = tone.stack;
  band(g, -hw + 0.5, hw - 0.5, (x) => edge(x) + pages * 0.55, lid);
  g.fill();
  // The spine: the back of the book, its highest part, a rounded ridge over the pages' edge that
  // ends where the covers do.
  g.fillStyle = tone.spine;
  g.beginPath();
  g.roundRect(-2.4, apex - 1, 4.8, pages + deep + 1, [2.4, 2.4, 0.6, 0.6]);
  g.fill();

  if (flying) {
    // The leaf's free edge goes from our left over the spine to our right, rising as it goes.
    const free = -Math.cos(a) * (hw - 1.5);
    const rise = RISE * Math.sin(a) ** 0.2;
    // Near the spine the leaf is too narrow to slant: it eases into a band at least 4 wide whose
    // top is all at the free edge's height, so it does not jump as it goes over.
    const narrow = clamp((4 - Math.abs(free)) / 4, 0, 1);
    const lo = Math.min(Math.min(0, free), free / 2 - 2);
    const hi = Math.max(Math.max(0, free), free / 2 + 2);
    const top: Edge = (x) => {
      const reach = mix(Math.min(1, Math.abs(x / (free || 1))) ** 0.6, 1, narrow);
      return Math.max(edge(x) - rise * reach, leafRoof(paint.eyes, x));
    };
    g.save();
    g.globalAlpha *= clamp(t / 0.03, 0, 1) * clamp((1 - t) / 0.12, 0, 1);
    // Two passes, an outline a little wider and then the paper. The light is on our left, as on
    // the covers: the leaf is white while it leans that way and in shade once over the spine.
    band(g, lo, hi, top, lid, 8);
    g.strokeStyle = tone.line;
    g.lineWidth = 1.8;
    g.stroke();
    g.fillStyle = a > Math.PI / 2 ? tone.shaded : tone.leaf;
    g.fill();
    g.restore();
  }
  // The hands at its lower outer corners, a little past them, never under the canvas.
  const grip = Math.min(base(hw) - 1.5, CANVAS - 5);
  hand(g, -hw + 1.5, grip, paint, 5);
  hand(g, hw - 1.5, grip, paint, 5);
};

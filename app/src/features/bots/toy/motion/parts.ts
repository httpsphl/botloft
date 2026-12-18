// How each part of a mascot's pose moves (rig.ts): its spring, and how near
// its place it must be to hold still.

import type { Part } from "./stage";

/** Each part's spring: how fast it moves and how much it swings. */
export const SPRINGS: Record<Part, [speed: number, damping: number]> = {
  yaw: [9, 0.82],
  pitch: [9, 0.82],
  roll: [9, 0.6],
  x: [10, 0.75],
  y: [13, 0.75],
  squash: [21, 0.52],
  lookX: [30, 1],
  lookY: [30, 1],
  open: [26, 1],
  smile: [24, 1],
  doze: [7, 1],
  propX: [12, 0.7],
  propY: [14, 0.6],
  propTurn: [12, 0.6],
  propPlay: [14, 1],
};

export const PARTS = Object.keys(SPRINGS) as Part[];

/** The parts that are of the thing in hand: its place, its tilt and its own play. */
export const IN_HAND: readonly Part[] = ["propX", "propY", "propTurn", "propPlay"];

/** How near its target each part must be to hold still there. */
export const NEAR: Record<Part, number> = {
  yaw: 1.5,
  pitch: 1.5,
  roll: 0.8,
  x: 0.5,
  y: 0.5,
  squash: 0.008,
  lookX: 0.4,
  lookY: 0.4,
  open: 0.05,
  smile: 0.05,
  doze: 0.03,
  propX: 0.5,
  propY: 0.5,
  propTurn: 1,
  propPlay: 0.05,
};

// The draws a script makes (stage.ts): each from the mascot's own random
// source, so every mascot varies its moves in its own way, always the same.

import { mix } from "./spring";
import type { Stage } from "./stage";

/** What a part of a script is: it yields the seconds to wait, as the script does. */
export type Steps = Generator<number, void, void>;

export const between = (stage: Stage, low: number, high: number): number =>
  mix(low, high, stage.random());
/** One side or the other: -1 or 1. */
export const either = (stage: Stage): number => (stage.random() < 0.5 ? -1 : 1);
export const chance = (stage: Stage, odds: number): boolean => stage.random() < odds;
/** A whole number from `low` to `high`, both included. */
export const count = (stage: Stage, low: number, high: number): number =>
  low + Math.floor(stage.random() * (high - low + 1));
export const pick = <T>(stage: Stage, all: T[]): T =>
  all[Math.floor(stage.random() * all.length)] as T;

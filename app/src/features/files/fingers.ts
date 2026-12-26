// The fingers on a picture (zoomer.ts): where they are together, how far
// apart, and how fast they were going when they let go.

import type { Point } from "./zoom";

/** How far back the speed of a throw is read (ms). */
const LATELY = 80;
/** A finger that rested this long before it lifted throws nothing. */
const RESTED = 60;

export class Fingers {
  private down = new Map<number, Point>();
  private trail: (Point & { at: number })[] = [];

  get count(): number {
    return this.down.size;
  }

  has(id: number): boolean {
    return this.down.has(id);
  }

  put(id: number, at: Point): void {
    this.down.set(id, at);
  }

  /** Whether it was there. The way so far was the hand's, not one finger's. */
  lift(id: number): boolean {
    const was = this.down.delete(id);
    if (this.down.size > 0) {
      this.trail = [];
    }
    return was;
  }

  /** The point between them, and how far apart they are. */
  hand(): { middle: Point; apart: number } {
    const [one, two] = [...this.down.values()];
    const first = one ?? { x: 0, y: 0 };
    const second = two ?? first;
    return {
      middle: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      apart: Math.hypot(first.x - second.x, first.y - second.y),
    };
  }

  /** The hand is at `point` now; `null` starts the way over. */
  went(point: Point | null, at = 0): void {
    this.trail = point
      ? [...this.trail.filter((past) => at - past.at < LATELY), { ...point, at }]
      : [];
  }

  /** How fast the hand is going at `now`, in px per ms. */
  speed(now: number): Point {
    const [first] = this.trail;
    const last = this.trail.at(-1);
    if (!first || !last || now - last.at > RESTED || last.at - first.at < 8) {
      return { x: 0, y: 0 };
    }
    const took = last.at - first.at;
    return { x: (last.x - first.x) / took, y: (last.y - first.y) / took };
  }
}

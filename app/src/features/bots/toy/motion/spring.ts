// The small physics under the mascots' motion (rig.ts): a spring that any
// new target can interrupt without a jump, a source of random numbers that
// is the same for the same mascot, and the few curves the scripts use.

/** Steps a spring at most this far at a time, so a stiff one stays stable at 30 frames a second. */
const SUBSTEP = 1 / 120;

/**
 * A value that moves to `target` as a weight on a spring: `speed` is how
 * fast (radians a second), `damping` how soon it stops swinging (1 never
 * passes the target, 0.4 wobbles a few times).
 */
export class Spring {
  value: number;
  target: number;
  velocity = 0;
  /** Multiplies `speed` for the move under way. */
  pace = 1;

  constructor(
    start: number,
    private readonly speed: number,
    private readonly damping: number,
  ) {
    this.value = start;
    this.target = start;
  }

  step(dt: number): void {
    const speed = this.speed * this.pace;
    for (let left = dt; left > 1e-6; left -= SUBSTEP) {
      const h = Math.min(left, SUBSTEP);
      const pull = speed * speed * (this.target - this.value);
      this.velocity += (pull - 2 * this.damping * speed * this.velocity) * h;
      this.value += this.velocity * h;
    }
  }

  /** At `value` at once, at rest. */
  jump(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.pace = 1;
  }

  /** Within `by` of its target and hardly moving. */
  settled(by: number): boolean {
    return Math.abs(this.target - this.value) < by && Math.abs(this.velocity) < by * 8;
  }
}

/** Numbers from 0 to 1, always the same ones for the same `seed` (0 to 1). */
export function randomFrom(seed: number): () => number {
  let state = Math.floor(seed * 0x7fffffff) + 1;
  return () => {
    // Park and Miller's generator.
    state = (state * 48271) % 0x7fffffff;
    return state / 0x7fffffff;
  };
}

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const mix = (from: number, to: number, k: number): number => from + (to - from) * k;

/** Starts and ends softly. */
export const smooth = (k: number): number => {
  const t = clamp(k, 0, 1);
  return t * t * (3 - 2 * t);
};

// What a mascot's scripts are written in (spec 44.4): the parts of the pose
// they aim, the things it may hold, the jumps, and the script itself (an
// `Act`), a generator that tells the mascot what to do and yields how many
// seconds to wait. The rig plays them (rig.ts).

/** The parts of the pose a script aims, in degrees and in units of a body 100 tall. */
export interface Aim {
  /** The head's turn: to the viewer's right, up, and leaning clockwise. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Where the body stands; negative `y` is up. */
  x: number;
  y: number;
  /** How flat the body is: 0.1 is a tenth shorter and a little wider, negative is taller. */
  squash: number;
  /** Where the eyes look: -5 to 5 to the sides, -6 (down) to 6 (up). */
  lookX: number;
  lookY: number;
  /** How open the eyes are, 0 to 1, before blinks. */
  open: number;
  /** The eyes curved into a smile, 0 to 1. */
  smile: number;
  /** The eyes shut in sleep, 0 to 1. */
  doze: number;
  /** Where the thing it holds is, from its own place, and how it is turned, in degrees. */
  propX: number;
  propY: number;
  propTurn: number;
  /** A part of that thing that moves, 0 to 1 (a page, a light), as its drawing uses it. */
  propPlay: number;
}

export type Part = keyof Aim;

/** Awake, facing the owner. */
export const FRONT: Aim = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  x: 0,
  y: 0,
  squash: 0,
  lookX: 0,
  lookY: 0,
  open: 1,
  smile: 0,
  doze: 0,
  propX: 0,
  propY: 0,
  propTurn: 0,
  propPlay: 0,
};

export interface Hop {
  /** How high, in units of a body 100 tall. */
  height: number;
  /** Seconds in the air; by default as a body that high would fall. */
  air?: number;
  /** Seconds crouching before it. */
  crouch?: number;
  /** How deep it crouches, as `squash`. */
  depth?: number;
  /** Whole turns in the air round its own height, negative to the left: its thin side shows. */
  spin?: number;
  /** Whole somersaults in the air, its face to the owner all the way, negative to the left. */
  flip?: number;
  /** Degrees it leans in the air. */
  lean?: number;
  /** How hard it lands: 1 as its height asks, 0 not at all. */
  land?: number;
}

/** The things a mascot may hold, each drawn over it (propArt.ts). */
export type Prop = "laptop" | "lens" | "book" | "cursor";

/** The thing it holds now: how far out it is, 0 to 1 and a little over, and its place. */
export interface Held {
  prop: Prop | null;
  out: number;
  x: number;
  y: number;
  turn: number;
  play: number;
}

/** What a script may do with the mascot. */
export interface Stage {
  /** Moves the parts given to there; the rest stay on their way. `pace` 2 moves twice as fast. */
  aim(to: Partial<Aim>, pace?: number): void;
  /** A short dip of the body, as under a light tap: 1 is about 4% of its height. */
  tap(strength?: number): void;
  /** Crouches, jumps and lands. While one is under way another is ignored. */
  hop(hop: Hop): void;
  blink(): void;
  /**
   * Takes this thing out, or puts away the one it has; one at a time. While one is put away the
   * place of the thing in hand (`propX` and the like) stands still, and the next comes out where
   * those parts are aimed by then: aim its place in the same step.
   */
  hold(prop: Prop | null): void;
  /** 0 to 1, the same series for the same mascot. */
  random(): number;
}

/** A script: yields the seconds to wait before it goes on. */
export type Act = (stage: Stage) => Generator<number, void, void>;

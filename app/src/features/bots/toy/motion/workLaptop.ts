// Working at a little laptop, as its agent works. The laptop stays out from
// task to task, and each task is its own way of sitting, readable from the
// whole outline at sidebar size: writing, head down, nodding along a line;
// running, sat back upright, waiting; thinking, leant back and away, looking
// up; searching, leant in close to one side, then the other; reading, calm
// along the lines; on the desktop, quick looks and a click. A new task flows
// from the pose it was in, and each gesture ends in a rest of its own length.

import type { Doing } from "../../mascotLook";
import { between, chance, count, either, type Steps } from "./dice";
import { clamp, mix } from "./spring";
import type { Act, Aim, Stage } from "./stage";

type Pose = Partial<Aim>;

/** The parts every pose sets, so a new task never keeps a lean from the last one. */
const AWAKE: Pose = { yaw: 0, roll: 0, x: 0, smile: 0, doze: 0 };

/** Keeps the laptop out and moves into `pose`, the eyes first, from wherever it was. */
function* settle(stage: Stage, light: number, pose: Pose, pace = 0.55): Steps {
  stage.hold("laptop");
  stage.aim({ propPlay: light }, 0.4);
  stage.aim({ lookX: pose.lookX ?? 0, lookY: pose.lookY ?? -0.6 });
  yield 0.12;
  stage.aim({ ...AWAKE, ...pose }, pace);
  yield between(stage, 0.45, 0.7);
}

/** Looks there first, and the head follows a beat later. */
function* glance(stage: Stage, eyes: Pose, head: Pose, pace = 1): Steps {
  stage.aim(eyes);
  yield between(stage, 0.08, 0.14);
  stage.aim(head, pace);
}

/** Rests a while, the head easing a little off `pose` on the way, so no two rests match. */
function* linger(stage: Stage, pose: Pose, low: number, high: number): Steps {
  const total = between(stage, low, high);
  const first = total * between(stage, 0.25, 0.6);
  yield first;
  const yaw = (pose.yaw ?? 0) + between(stage, -3.5, 3.5);
  stage.aim({ yaw, pitch: (pose.pitch ?? 0) + between(stage, -2, 2) }, 0.3);
  yield total - first;
}

/** Head down into the screen, `depth` its pitch. */
const writing = (pitch: number): Pose => ({ pitch, y: 1.5, squash: 0.05, lookY: -1.8, open: 0.9 });

const write: Act = function* (stage) {
  let [yaw, depth] = [-8, -10];
  yield* settle(stage, 1, { ...writing(depth), yaw, lookX: -2.6 });
  for (;;) {
    // A line of any length: the eyes reach each word, the head drifts after
    // them, and a small nod lands with each word.
    const words = count(stage, 2, 6);
    const start = yaw;
    const end = chance(stage, 0.25) ? between(stage, -1, 4) : between(stage, 5, 10);
    for (let word = 1; word <= words; word++) {
      yaw = mix(start, end, word / words);
      stage.aim({ lookX: clamp(yaw / 3.4, -3, 3), lookY: between(stage, -2.2, -1.5) });
      stage.aim({ yaw, roll: yaw / 6 }, 0.4);
      stage.aim({ pitch: depth - 3.5, y: 2.6 }, 1.1);
      yield 0.13;
      stage.aim({ pitch: depth, y: 1.5 }, 0.6);
      yield between(stage, 0.3, 0.65);
      // Now and then a word that takes a moment to find.
      if (word < words && chance(stage, 0.12)) yield between(stage, 0.5, 1.1);
    }
    // The end of the line: one firm nod, its eyes still over the lid, then it lifts a little and rests.
    stage.aim({ pitch: depth - 4.5, y: 2.7, squash: 0.06 }, 1.2);
    yield 0.2;
    stage.aim({ pitch: depth + 3, y: 0.8, squash: 0.04 }, 0.55);
    yield 0.4;
    const after = stage.random();
    if (after < 0.45) {
      // Stays on what it wrote.
      yield* linger(stage, { yaw, pitch: depth + 3 }, 0.4, 1.1);
    } else if (after < 0.7) {
      // Reads the line back, the head going slowly to its start.
      yaw = start * 0.7;
      stage.aim({ lookX: yaw / 3.4, lookY: -2, yaw, roll: yaw / 6 }, 0.28);
      yield between(stage, 1, 1.8);
    } else if (after < 0.88) {
      // Sits up a moment to look the whole of it over.
      const up = { pitch: -3, y: 0, squash: 0.01, yaw: 0, roll: 0 };
      yield* glance(stage, { lookX: 0, lookY: -0.6 }, up, 0.5);
      yield* linger(stage, up, 0.8, 1.6);
    } else {
      yield between(stage, 0.2, 0.5);
    }
    // Back to the start of the next line, and down into it.
    [yaw, depth] = [between(stage, -10, -5), between(stage, -11.5, -8.5)];
    const next = { ...writing(depth), yaw, roll: yaw / 6 };
    yield* glance(stage, { lookX: yaw / 3.4, lookY: -1.8 }, next, 0.5);
    yield between(stage, 0.3, 0.7);
  }
};

/** Sat back and upright, watching the screen; `back` 1 sits further back, -1 comes closer. */
const watching = (back: number): Pose => {
  const [pitch, y, squash] = [2 + 3 * back, -1.5 - 1.2 * back, -0.03 - 0.015 * back];
  return { pitch, y, squash, lookY: -0.8 + 0.4 * back, open: 1 };
};

const run: Act = function* (stage) {
  let [back, eyes] = [0, 0];
  yield* settle(stage, 0.65, { ...watching(back), lookX: 0 }, 0.45);
  for (;;) {
    const next = stage.random();
    if (next < 0.2) {
      // Waits, patiently, as long as it takes.
      yield* linger(stage, { ...watching(back), yaw: 6 * eyes }, 1.2, 4);
    } else if (next < 0.6) {
      // Follows the output a while, one way or the other, for as long as it runs.
      const way = eyes > 0.5 ? -1 : eyes < -0.5 ? 1 : either(stage);
      for (let step = count(stage, 1, 4); step > 0; step--) {
        eyes = clamp(eyes + way * between(stage, 0.4, 1.1), -1.3, 1.3);
        stage.aim({ lookX: 2.4 * eyes, lookY: between(stage, -1.4, -0.3) }, 0.5);
        stage.aim({ yaw: 6 * eyes }, 0.35);
        yield between(stage, 0.3, 1);
      }
      yield between(stage, 0.4, 1.6);
    } else if (next < 0.78) {
      // A line lands: the screen brightens and it nods at it.
      stage.aim({ propPlay: 1, lookY: -2, lookX: 0 }, 2);
      eyes = 0;
      yield 0.1;
      stage.aim({ pitch: -9 + 2 * back, y: 1 - back, squash: 0.02, yaw: 0 }, 1.1);
      yield 0.28;
      stage.aim({ ...watching(back), propPlay: 0.65 }, 0.55);
      yield between(stage, 0.7, 1.8);
    } else if (next < 0.9) {
      // Settles further back for a long wait, or comes closer again.
      back = back > 0.5 ? between(stage, -0.6, 0.2) : between(stage, 0.7, 1.2);
      stage.aim(watching(back), 0.35);
      yield between(stage, 1.2, 2.6);
    } else {
      // Looks away while it waits, sometimes with the eyes alone, and back.
      const [side, turn] = [either(stage), chance(stage, 0.4) ? 0 : between(stage, 0.6, 1.1)];
      const away = { yaw: 16 * turn * side, roll: 4 * turn * side, x: 1.5 * turn * side };
      yield* glance(stage, { lookX: 3.4 * side, lookY: between(stage, 0.4, 2.4) }, away, 0.5);
      yield between(stage, 0.8, 2.4);
      eyes = 0;
      const home = { ...watching(back), yaw: 0, roll: 0, x: 0 };
      yield* glance(stage, { lookX: 0, lookY: -0.8 }, home, 0.5);
      yield between(stage, 0.6, 1.4);
    }
  }
};

/** Reads lines off the screen; `browsing` reads less, scrolls more and clicks links. */
const reading = (browsing: boolean): Act =>
  function* (stage) {
    const start = { pitch: -5, y: 1, squash: 0.02, yaw: -6, lookX: -2.3, lookY: -0.6, open: 0.92 };
    yield* settle(stage, 1, start);
    for (;;) {
      const lines = browsing ? count(stage, 2, 3) : count(stage, 3, 5);
      for (let line = 0; line < lines; line++) {
        const down = line / Math.max(1, lines - 1);
        const eyesY = mix(-0.3, -2.2, down);
        // Back to the line's start, then the head runs along it, the eyes in stops.
        const [from, to] = [between(stage, -7, -4), between(stage, 3, 9)];
        stage.aim({ lookX: from / 2.6, lookY: eyesY }, 0.6);
        stage.aim({ yaw: from, pitch: mix(-4, -9, down), y: mix(0.5, 2, down) }, 0.6);
        yield between(stage, 0.25, 0.45);
        stage.aim({ yaw: to }, 0.22);
        const stops = count(stage, 2, 4);
        for (let stop = 1; stop <= stops; stop++) {
          stage.aim({ lookX: mix(from, to, stop / stops) / 2.6, lookY: eyesY });
          yield between(stage, 0.35, 0.75);
        }
      }
      if (chance(stage, browsing ? 0.75 : 0.5)) {
        // Scrolls: a small nod, the page jumps, the eyes go back up.
        stage.aim({ pitch: -11, y: 2, lookY: -2.4 }, 0.9);
        stage.aim({ propPlay: 0.7 }, 3);
        yield 0.25;
        stage.aim({ pitch: -4, y: 0.5, lookY: -0.4, propPlay: 1 }, 0.6);
        yield 0.4;
      }
      if (browsing && chance(stage, 0.5)) {
        // Clicks a link and waits for the page, still.
        stage.tap(0.5);
        stage.aim({ propPlay: 0.35, lookX: 0, lookY: -1 }, 2);
        stage.aim({ yaw: 0 }, 0.5);
        yield between(stage, 0.9, 1.8);
        stage.aim({ propPlay: 1 }, 0.8);
      }
      yield* linger(stage, { yaw: 2, pitch: -4 }, 0.5, 1.6);
    }
  };

/** Leaning in close toward a side of the screen, squinting at it; `far` is how far. */
const LEANT_IN: Pose = { pitch: -8, y: 2, squash: 0.05, lookY: -1.6, open: 0.74 };
const peering = (side: number, far = 1): Pose => {
  const k = far * side;
  return { ...LEANT_IN, yaw: 27 * k, roll: 5 * k, x: 5.5 * k, lookX: 3.6 * side };
};

const search: Act = function* (stage) {
  let side = either(stage);
  yield* settle(stage, 1, peering(side), 0.6);
  for (;;) {
    // Peers up and down that side.
    for (let look = count(stage, 1, 4); look > 0; look--) {
      stage.aim({ lookY: look % 2 ? -2.4 : -0.2, lookX: (2.4 + look * 0.4) * side });
      yield between(stage, 0.35, 0.9);
    }
    if (chance(stage, 0.3)) {
      // Closer still, at something small.
      stage.aim({ y: 3.2, pitch: -11, x: 6.5 * side, squash: 0.06, open: 0.62 }, 0.7);
      yield between(stage, 0.8, 1.4);
    }
    const next = stage.random();
    if (next < 0.2) {
      // Sits up a moment, as if what it found might be it.
      const up = { ...AWAKE, pitch: -2, y: 0.5, squash: 0 };
      yield* glance(stage, { lookX: 0, lookY: -0.3, open: 1 }, up, 0.6);
      yield* linger(stage, up, 0.9, 1.6);
    } else if (next < 0.35) {
      yield* linger(stage, peering(side), 0.5, 1.1);
      continue;
    } else if (next < 0.5) {
      // Down the middle a while, then to either side.
      const middle = { ...LEANT_IN, ...AWAKE, lookX: 0 };
      yield* glance(stage, { lookX: 0, lookY: -2 }, middle, 0.6);
      yield* linger(stage, middle, 0.8, 1.6);
    }
    side = next < 0.5 ? either(stage) : -side; // Over to another side.
    const there = peering(side, between(stage, 0.93, 1.12));
    yield* glance(stage, { lookX: 3.6 * side, lookY: -1.6 }, there, 0.65);
    // Stays there a good while now and then, so its crossings never beat a rhythm.
    if (chance(stage, 0.35)) yield* linger(stage, there, 1.2, 3);
    else yield between(stage, 0.5, 0.8);
  }
};

/** Leaning well back and away from the screen, looking up; `far` is how far. */
const musing = (side: number, far = 1): Pose => {
  const k = far * side;
  const lean = { roll: 13 * k, yaw: 18 * k, x: 4.5 * k, pitch: 13 * far };
  return { ...lean, y: -2.5, squash: -0.04, lookX: 3 * side, lookY: 4.6, open: 1 };
};

const think: Act = function* (stage) {
  let [side, far] = [either(stage), 1];
  yield* settle(stage, 0.75, musing(side), 0.45);
  for (;;) {
    // Holds the thought a good while, the head easing a little.
    yield* linger(stage, musing(side, far), 2.4, 5.2);
    const next = stage.random();
    far = between(stage, 0.95, 1.12);
    if (next < 0.28) {
      // A look back at the screen, half turning to it, then away again.
      const half = { pitch: 0, roll: 5 * side, yaw: 4 * side, x: 2 * side, y: 0, squash: 0 };
      yield* glance(stage, { lookX: -side, lookY: -1 }, half, 0.6);
      yield between(stage, 0.8, 1.5);
      yield* glance(stage, { lookX: 3 * side, lookY: 4.6 }, musing(side, far), 0.5);
    } else if (next < 0.55) {
      // Turns the thought over the other way.
      side = -side;
      yield* glance(stage, { lookX: 3 * side, lookY: 4.6 }, musing(side, far), 0.42);
    } else if (next < 0.75) {
      // Sinks deeper into it, or eases a little.
      stage.aim(musing(side, far), 0.3);
    }
  }
};

const control: Act = function* (stage) {
  yield* settle(stage, 1, { pitch: -5, y: 1, squash: 0.02, lookX: 0, lookY: -1.2, open: 1 }, 0.7);
  let x = 0;
  for (;;) {
    // The cursor goes well away, so the move reads: the eyes jump, the head follows.
    const way = x > 0.3 ? -1 : x < -0.3 ? 1 : either(stage);
    x = clamp(x + way * between(stage, 0.8, 1.5), -1, 1);
    const y = between(stage, -1, 0.4);
    const head = { yaw: 16 * x, roll: 3 * x, pitch: -5 + 4 * y, x: 1.8 * x };
    yield* glance(stage, { lookX: 3.6 * x, lookY: -1 + 1.8 * y }, head, 1.3);
    yield between(stage, 0.25, 0.5);
    for (let click = chance(stage, 0.2) ? 2 : 1; click > 0; click--) {
      // The click: a short, sharp nod down and back.
      stage.tap(0.45);
      stage.aim({ pitch: head.pitch - 5, propPlay: 0.75 }, 1.8);
      yield 0.14;
      stage.aim({ pitch: head.pitch, propPlay: 1 }, 1);
      yield 0.2;
    }
    if (chance(stage, 0.3)) yield* linger(stage, head, 1.4, 2.8);
    else yield between(stage, 0.4, 1);
  }
};

const [read, browse] = [reading(false), reading(true)];
const ACTS: Record<Doing, Act> = { write, run, read, browse, search, think, ask: think, control };

export const workLaptop = (doing: Doing | null): Act => ACTS[doing ?? "think"];

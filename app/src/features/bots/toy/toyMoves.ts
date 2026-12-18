// What a toy does in each mood (spec 44.4): the still pose it goes home to,
// the script of its work, the one it plays once when its mood changes, and
// the small ones it plays by itself while it holds still. The scripts are
// in motion/, and the rig there plays them.

import type { Doing } from "../mascotLook";
import { asleep, momentOf, type Seen } from "../mascotMoments";
import type { Mood } from "../mascotMood";
import { call, cheer, FIDGETS, fallAsleep, HOMES, wake } from "./motion/moments";
import type { Act, Aim, Stage } from "./motion/stage";
import { workObjects } from "./motion/workObjects";

type Still = keyof typeof HOMES;

/** How often, on average, a still toy makes a small move of its own. */
const EVERY_MS: Record<Still, number> = {
  awake: 14000,
  waiting: 14000,
  tired: 16000,
  asleep: 30000,
};

function stillOf(mood: Mood | undefined): Still {
  if (asleep(mood)) return "asleep";
  if (mood === "waiting" || mood === "tired") return mood;
  return "awake";
}

/** The pose it holds still in. */
export function homeOf(mood: Mood | undefined): Aim {
  return HOMES[stillOf(mood)];
}

/** The script it plays on and on while it works; `null` in any other mood. */
export function workOf(mood: Mood | undefined, doing: Doing | null): Act | null {
  // Where nothing says what the agent does (the phone, the site), it writes.
  return mood === "working" ? workObjects(doing ?? "write") : null;
}

/** One script after another. */
function both(first: Act, second: Act): Act {
  return function* (stage: Stage) {
    yield* first(stage);
    yield* second(stage);
  };
}

const cheerThenSleep = both(cheer, fallAsleep);
const wakeThenSleep = both(wake, fallAsleep);

/** What it plays once as its mood changes from `last`, if anything. */
export function changeOf(last: Seen, mood: Mood | undefined): Act | null {
  switch (momentOf(last, mood)) {
    case "cheer":
      return cheerThenSleep;
    case "wake":
      return asleep(mood) ? wakeThenSleep : wake;
    case "sleep":
      return fallAsleep;
    default:
      // Starts to wait for the owner: it asks, once, then waits.
      return mood === "waiting" && last.mood && last.mood !== mood ? call : null;
  }
}

/** The small moves of `mood`, picked with `random` and never the same twice in a row. */
export function fidgetsOf(random: () => number): {
  everyMs(mood: Mood | undefined): number;
  next(mood: Mood | undefined): Act;
} {
  let last: Act | null = null;
  return {
    everyMs: (mood) => EVERY_MS[stillOf(mood)],
    next(mood) {
      const all: Act[] = FIDGETS[stillOf(mood)];
      const others = all.filter((act) => act !== last);
      const from = others.length > 0 ? others : all;
      last = from[Math.floor(random() * from.length)] as Act;
      return last;
    },
  };
}

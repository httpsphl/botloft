// An agent that ended its turn with something still running (spec 7.11):
// a command that only waits a few seconds for a page, a build, an agent
// elsewhere. Claude Code brings it back by itself when that ends, so to the
// owner it is neither free nor asleep: it waits.

import type { BackgroundTask, Bot } from "../../lib/protocol.gen";

export interface Standby {
  /** What it waits for: the wait due first, else what it left running last. */
  task: BackgroundTask;
  /** When that wait is due to end, in Unix ms; `null` when nothing says. */
  until: number | null;
}

/** As much of a bot as says whether it waits; a list without `background` has none. */
export type Waits = Pick<Bot, "state" | "paused"> & { background?: BackgroundTask[] };

/** What `bot` waits for, or `null` when it works, is free or is held. */
export function standbyOf(bot: Waits, crewPaused = false): Standby | null {
  const tasks = bot.background ?? [];
  if (bot.state !== "idle" || bot.paused || crewPaused || tasks.length === 0) {
    return null;
  }
  let due: BackgroundTask | null = null;
  let last = tasks[0] as BackgroundTask;
  for (const task of tasks) {
    if (task.until !== null && (due === null || task.until < (due.until as number))) {
      due = task;
    }
    if (task.seenAt > last.seenAt) {
      last = task;
    }
  }
  return due ? { task: due, until: due.until } : { task: last, until: null };
}

/** What is left of a wait, as whole seconds the eye can follow: "8 s", "1 min 20 s". */
export function countdown(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const rest = seconds % 60;
  return rest === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${rest} s`;
}

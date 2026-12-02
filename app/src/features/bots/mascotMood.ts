// What every mascot shares, the toy (spec 44) and the flame (spec 15.3):
// the moods a bot's state gives it, and Botloft's and the Maker's colors.

import type { Bot } from "../../lib/protocol.gen";
import { MOMENT_MS } from "./mascotMoments";

/**
 * `idle` is a bot with nothing to do: it sleeps, as a `sleeping` (paused
 * or stopped) one does. `awake` is a mascot that is no bot's.
 */
export type Mood = "awake" | "idle" | "working" | "waiting" | "tired" | "sleeping";

/** Botloft's own mascot, as on the app icon: the color that shows the drawing as drawn. */
export const BOTLOFT_COLOR = "#FF7A59";

/** The Maker's color: its mascot is white (spec 36.3). */
export const MAKER_COLOR = "#FFFFFF";

/** How the mascot of `bot` moves, from what the bot is doing. */
export function moodOf(bot: Pick<Bot, "state" | "paused">, crewPaused = false): Mood {
  if (
    bot.paused ||
    crewPaused ||
    bot.state === "offline" ||
    bot.state === "sleeping" ||
    bot.state === "archived"
  ) {
    return "sleeping";
  }
  switch (bot.state) {
    case "busy":
    case "launching":
      return "working";
    case "needs_approval":
      return "waiting";
    case "rate_limited":
      return "tired";
    default:
      return "idle";
  }
}

/** How long the mascot cheers when its bot finishes (gestures.ts). */
export const CHEER_MS = MOMENT_MS.cheer;

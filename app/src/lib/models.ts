// Names for the Claude models (spec 7.4, 53.3): the ids Claude Code reports
// and the families an agent can follow. Any family reads well, also one
// that came after this version of the app.

import type { Bot, BotModel } from "./protocol.gen";

const VERSION = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$/;
const FAMILY = /^[a-z]+$/;

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * "claude-opus-5-5" -> "Opus 5.5" and "opus" -> "Opus"; a name in another
 * form stays as it is.
 */
export function modelName(id: string): string {
  if (FAMILY.test(id)) {
    return capital(id);
  }
  const match = VERSION.exec(id);
  if (!match) {
    return id;
  }
  const [, family = "", major, minor] = match;
  return minor === undefined
    ? `${capital(family)} ${major}`
    : `${capital(family)} ${major}.${minor}`;
}

/** The family of a model id ("opus"), if it is one of Claude's. */
export function modelFamily(id: string): string | null {
  return VERSION.exec(id)?.[1] ?? null;
}

/**
 * The version an agent runs on: the one it is held at (spec 53.4), or what
 * Claude Code last reported, when that is of the model it has now.
 */
export function runningVersion(
  bot: { model: BotModel } & Partial<Pick<Bot, "modelVersion" | "modelInUse">>,
): string | null {
  if (bot.modelVersion) {
    return bot.modelVersion;
  }
  const used = bot.modelInUse ?? null;
  if (used === null || bot.model === "default") {
    return used;
  }
  return modelFamily(used) === bot.model ? used : null;
}

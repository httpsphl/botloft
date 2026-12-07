// Assistants (spec 46): agents in none of the owner's crews. Each lives
// alone in a hidden crew the daemon keeps for it (`Crew.system` is "solo"),
// which the crew lists leave out.

import type { Messages } from "../i18n";
import type { Bot, Crew } from "../lib/protocol.gen";
import { type AppState, crewList } from "./app";

/** `Crew.system` of an assistant's hidden crew. */
export const SOLO = "solo";

export function isSolo(crew: Crew | null | undefined): boolean {
  return crew?.system === SOLO;
}

/** Whether `bot` is an assistant. */
export function isAssistant(state: AppState, bot: Bot): boolean {
  return isSolo(state.crews[bot.crewId]);
}

/** The owner's assistants, oldest first. */
export function assistantList(state: AppState): Bot[] {
  return Object.values(state.bots)
    .filter((bot) => isSolo(state.crews[bot.crewId]))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/**
 * The main assistant (spec 49.1): the one the owner chose, while it is
 * still an active assistant.
 */
export function mainAssistant(state: AppState): Bot | undefined {
  const bot = state.mainAssistantId ? state.bots[state.mainAssistantId] : undefined;
  return bot && bot.archivedAt === null && isSolo(state.crews[bot.crewId]) ? bot : undefined;
}

/**
 * The main assistant when it is all the owner has: no crew and no other
 * assistant. The app opens on its chat then (spec 49.1).
 */
export function onlyMain(state: AppState): Bot | undefined {
  const main = mainAssistant(state);
  const alone = crewList(state).length === 0 && assistantList(state).length === 1;
  return alone ? main : undefined;
}

/** Whether `bot` is the main assistant. */
export function isMain(state: AppState, bot: Pick<Bot, "id">): boolean {
  return mainAssistant(state)?.id === bot.id;
}

/** The assistants' hidden crews, oldest first. */
export function soloCrews(state: AppState): Crew[] {
  return Object.values(state.crews)
    .filter(isSolo)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Where an agent sits, in words: its crew's name, or "Assistant". */
export function placeName(t: Messages, crew: Crew | null | undefined): string {
  if (!crew) {
    return "";
  }
  return isSolo(crew) ? t.assistants.place : crew.name;
}

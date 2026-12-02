// Assistants (spec 46): agents in none of the owner's crews. Each lives
// alone in a hidden crew the daemon keeps for it (`Crew.system` is "solo"),
// which the crew lists leave out.

import type { Messages } from "../i18n";
import type { Bot, Crew } from "../lib/protocol.gen";
import type { AppState } from "./app";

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

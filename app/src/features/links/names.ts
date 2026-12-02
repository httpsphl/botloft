// How the Connections page names a link's ends and what it lets through.

import type { Messages } from "../../i18n";
import type { Bot, BotId, Crew, CrewId, LinkEnd } from "../../lib/protocol.gen";
import { isSolo } from "../../store/assistants";
import type { Kinds } from "./graph";

type Words = Messages["links"];

/**
 * A crew by its name; one agent by its name and its crew's; an assistant
 * (spec 46), alone in its hidden crew, by its name.
 */
export function endName(
  end: LinkEnd,
  crews: Record<CrewId, Crew>,
  bots: Record<BotId, Bot>,
  words: Words,
): string {
  if (end.kind === "crew") {
    return crews[end.crewId]?.name ?? "";
  }
  const bot = bots[end.botId];
  if (!bot) {
    return "";
  }
  const crew = crews[bot.crewId];
  return isSolo(crew) ? bot.name : words.oneAgent(bot.name, crew?.name ?? "");
}

/** "Talk · Change the files": changing files says reading too. */
export function kindsText(kinds: Kinds, words: Words): string {
  return [
    kinds.talk && words.kinds.talk,
    kinds.edit ? words.kinds.edit : kinds.read && words.kinds.read,
  ]
    .filter(Boolean)
    .join(" · ");
}

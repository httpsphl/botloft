// The places the search can go to (spec 8.8): agents, crews and parts of
// Settings whose name has what the owner typed, found here in the app
// without asking the daemon. With nothing typed, the agents opened last.

import type { BotId, CrewId } from "../../lib/protocol.gen";
import { type Page, plain } from "../account/settingsIndex";

export type Jump = (
  | { kind: "bot"; id: BotId }
  | { kind: "crew"; id: CrewId }
  | { kind: "settings"; id: Page }
) & {
  name: string;
  /** Where it is: an agent's crew, "Crew", "Settings". */
  detail: string;
};

export type JumpKind = Jump["kind"];

/** The places that may be gone to, each list in the order the app shows it. */
export interface Places {
  /** In the order of the list on the left. */
  bots: Jump[];
  crews: Jump[];
  settings: Jump[];
}

/** At most this many places at once. */
export const MOST = 6;
/** With nothing typed, at most this many agents. */
export const RECENT = 5;
/** The word "Settings" brings all its parts from this many letters of its start. */
const SETTINGS_FROM = 3;

const KIND_ORDER: Record<JumpKind, number> = { bot: 0, crew: 1, settings: 2 };

/** 0: a word of the name starts with `wanted`; 1: the name has it; null: neither. */
function rank(name: string, wanted: string): number | null {
  const text = plain(name);
  if (!text.includes(wanted)) {
    return null;
  }
  const words = text.split(/[^\p{L}\p{N}]+/u);
  return text.startsWith(wanted) || words.some((word) => word.startsWith(wanted)) ? 0 : 1;
}

interface Found {
  jump: Jump;
  /** As `rank` gives it; 2 for a part of Settings found by the word "Settings". */
  rank: number;
  /** Where it was in `Places`. */
  index: number;
}

function byRank(a: Found, b: Found): number {
  const byName = a.rank < 2 ? a.jump.name.localeCompare(b.jump.name) : 0;
  return (
    a.rank - b.rank ||
    KIND_ORDER[a.jump.kind] - KIND_ORDER[b.jump.kind] ||
    byName ||
    a.index - b.index
  );
}

/**
 * The places for `query`. Typed: the ones whose name has it, those where a
 * word starts with it first, agents before crews before Settings, then by
 * name. A part of Settings is found by the start of the word "Settings"
 * too, after the rest, in the column's order. Empty: the agents opened
 * last, by `openedAt` (the last time each was opened, in any conversation).
 */
export function jumpsFor(
  places: Places,
  query: string,
  openedAt: Record<BotId, number>,
  settingsWord: string,
): Jump[] {
  const wanted = plain(query);
  if (wanted === "") {
    return recent(places.bots, openedAt);
  }
  // Only the start of the word, and not a letter or two that most words
  // have, or "co" would bring every part of "Configurações".
  const allSettings = wanted.length >= SETTINGS_FROM && rank(settingsWord, wanted) === 0;
  const found: Found[] = [];
  const all = [...places.bots, ...places.crews, ...places.settings];
  for (const [index, jump] of all.entries()) {
    const byName = rank(jump.name, wanted);
    if (byName !== null) {
      found.push({ jump, rank: byName, index });
    } else if (jump.kind === "settings" && allSettings) {
      found.push({ jump, rank: 2, index });
    }
  }
  found.sort(byRank);
  return found.slice(0, MOST).map((each) => each.jump);
}

/** The agents opened last, newest first, then the rest in the list's order. */
function recent(bots: Jump[], openedAt: Record<BotId, number>): Jump[] {
  const seen = bots
    .filter((bot) => openedAt[bot.id] !== undefined)
    .sort((a, b) => (openedAt[b.id] ?? 0) - (openedAt[a.id] ?? 0));
  const rest = bots.filter((bot) => openedAt[bot.id] === undefined);
  return [...seen, ...rest].slice(0, RECENT);
}

// The links between crews and agents (spec 10.4) as the map draws them: one
// line per pair of crews, with what goes each way. A link of one agent
// counts for the crew it is in now.

import type { Bot, BotId, CrewId, CrewLink, LinkEnd } from "../../lib/protocol.gen";

export interface Pair {
  /** `a|b`, the two crews' ids in order. */
  key: string;
  a: CrewId;
  b: CrewId;
  /** The links from `a` to `b`, and from `b` to `a`, oldest first. */
  ab: CrewLink[];
  ba: CrewLink[];
}

/** What a set of links lets through, all together. */
export interface Kinds {
  talk: boolean;
  read: boolean;
  edit: boolean;
}

export const NOTHING: Kinds = { talk: false, read: false, edit: false };

/** What the page shows beside the map: a line, a crew, or every link. */
export type Chosen = { kind: "pair"; key: string } | { kind: "crew"; crewId: CrewId } | null;

export function pairKey(a: CrewId, b: CrewId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** The crew an end is in now; `null` for an agent not shown. */
export function crewOf(end: LinkEnd, bots: Record<BotId, Bot>): CrewId | null {
  return end.kind === "crew" ? end.crewId : (bots[end.botId]?.crewId ?? null);
}

export function isWhole(link: CrewLink): boolean {
  return link.from.kind === "crew" && link.to.kind === "crew";
}

/** The line of each pair of `shown` crews that has a link, in `links`' order. */
export function pairsOf(
  links: readonly CrewLink[],
  bots: Record<BotId, Bot>,
  shown: ReadonlySet<CrewId>,
): Pair[] {
  const pairs = new Map<string, Pair>();
  for (const link of links) {
    const from = crewOf(link.from, bots);
    const to = crewOf(link.to, bots);
    if (!from || !to || from === to || !shown.has(from) || !shown.has(to)) {
      continue;
    }
    const key = pairKey(from, to);
    let pair = pairs.get(key);
    if (!pair) {
      const [a, b] = from < to ? [from, to] : [to, from];
      pair = { key, a, b, ab: [], ba: [] };
      pairs.set(key, pair);
    }
    (from === pair.a ? pair.ab : pair.ba).push(link);
  }
  return [...pairs.values()];
}

/** Everything `list` lets through. */
export function kindsOf(list: readonly CrewLink[]): Kinds {
  return list.reduce<Kinds>(
    (all, link) => ({
      talk: all.talk || link.talk,
      read: all.read || link.read,
      edit: all.edit || link.edit,
    }),
    NOTHING,
  );
}

export function sameEnd(a: LinkEnd, b: LinkEnd): boolean {
  return a.kind === "crew"
    ? b.kind === "crew" && a.crewId === b.crewId
    : b.kind === "bot" && a.botId === b.botId;
}

/**
 * What linking `from` to `to` for talking leaves: talking, and the files
 * the link already let through.
 */
export function withTalk(links: readonly CrewLink[], from: LinkEnd, to: LinkEnd): Kinds {
  const had = links.find((link) => sameEnd(link.from, from) && sameEnd(link.to, to));
  return { talk: true, read: had?.read ?? false, edit: had?.edit ?? false };
}

/** The crew-to-crew link of one way, if there is one. */
export function wholeOf(list: readonly CrewLink[]): CrewLink | undefined {
  return list.find(isWhole);
}

/** The links of one agent, on either end, in one way. */
export function agentLinksOf(list: readonly CrewLink[]): CrewLink[] {
  return list.filter((link) => !isWhole(link));
}

/** The links that leave `crew` and those that reach it, by the other crew. */
export function linksOfCrew(
  pairs: readonly Pair[],
  crew: CrewId,
): { out: { other: CrewId; links: CrewLink[] }[]; in: { other: CrewId; links: CrewLink[] }[] } {
  const out: { other: CrewId; links: CrewLink[] }[] = [];
  const into: { other: CrewId; links: CrewLink[] }[] = [];
  for (const pair of pairs) {
    if (pair.a !== crew && pair.b !== crew) {
      continue;
    }
    const mine = pair.a === crew;
    const other = mine ? pair.b : pair.a;
    const leaving = mine ? pair.ab : pair.ba;
    const coming = mine ? pair.ba : pair.ab;
    if (leaving.length > 0) {
      out.push({ other, links: leaving });
    }
    if (coming.length > 0) {
      into.push({ other, links: coming });
    }
  }
  return { out, in: into };
}

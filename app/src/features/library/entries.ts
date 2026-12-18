// What the library lists (spec 51): the documents agents showed and the
// files they made, as one list, newest first, and the search and filters
// over it.

import type {
  Bot,
  BotFile,
  BotId,
  CardDocument,
  CardItem,
  ChatItem,
  Crew,
  CrewId,
  Library,
} from "../../lib/protocol.gen";
import { plain } from "../account/settingsIndex";
import { FILE_GROUPS, type FileGroup, fileKind, kindGroup } from "../files/kinds";

interface Common {
  id: string;
  /** When it last changed, Unix ms. */
  at: number;
  title: string;
  group: FileGroup;
  /** Who made it or, when nobody is known to have, who can read it. */
  bot: Bot;
  crew: Crew;
  /** `bot` made it; false for what only showed up in the crew's folder. */
  own: boolean;
}

export type DocumentEntry = Common & {
  kind: "document";
  item: ChatItem;
  card: CardItem;
  doc: CardDocument;
};
export type FileEntry = Common & { kind: "file"; file: BotFile };
export type Entry = DocumentEntry | FileEntry;

/** Newest first. What belongs to an agent the app does not know is left out. */
export function entriesOf(
  library: Library,
  bots: Record<BotId, Bot>,
  crews: Record<CrewId, Crew>,
): Entry[] {
  const entries: Entry[] = [];
  for (const item of library.documents) {
    const bot = bots[item.botId];
    const crew = bot && crews[bot.crewId];
    const card = item.body.kind === "card" ? item.body : null;
    if (bot && crew && card?.document) {
      entries.push({
        kind: "document",
        id: item.id,
        at: item.updatedAt,
        title: card.title,
        group: "documents",
        bot,
        crew,
        own: true,
        item,
        card,
        doc: card.document,
      });
    }
  }
  for (const { botId, crewId, own, file } of library.files) {
    const bot = bots[botId];
    const crew = crews[crewId];
    if (bot && crew) {
      entries.push({
        kind: "file",
        id: file.path,
        at: file.modifiedAt,
        title: file.name,
        group: kindGroup(fileKind(file.mediaType, file.name)),
        bot,
        crew,
        own,
        file,
      });
    }
  }
  return entries.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/**
 * The entries of the crew (or the assistant's hidden one) whose name,
 * summary, folder, agent or crew has every word; `null` is everywhere.
 * `placeOf` is what the row calls the crew. A file nobody is known to have
 * made is not found by the agent the app reads it through.
 */
export function matching(
  entries: Entry[],
  words: string,
  crewId: CrewId | null,
  placeOf: (crew: Crew) => string = (crew) => crew.name,
): Entry[] {
  const wanted = plain(words).split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (crewId !== null && entry.crew.id !== crewId) {
      return false;
    }
    if (wanted.length === 0) {
      return true;
    }
    const about = entry.kind === "document" ? entry.doc.summary : entry.file.folder;
    const maker = entry.own ? `${entry.bot.name} ${placeOf(entry.crew)}` : entry.crew.name;
    const text = plain(`${entry.title} ${about} ${maker}`);
    return wanted.every((word) => text.includes(word));
  });
}

/** The kinds present, in the chips' order, each with how many there are. */
export function groupsIn(entries: Entry[]): { group: FileGroup; count: number }[] {
  return FILE_GROUPS.map((group) => ({
    group,
    count: entries.filter((entry) => entry.group === group).length,
  })).filter(({ count }) => count > 0);
}

/** `entries`, still newest first, with the ones of each day together. */
export function byDay(entries: Entry[]): { day: number; entries: Entry[] }[] {
  const days: { day: number; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const day = new Date(entry.at).setHours(0, 0, 0, 0);
    const last = days.at(-1);
    if (last?.day === day) {
      last.entries.push(entry);
    } else {
      days.push({ day, entries: [entry] });
    }
  }
  return days;
}

/** How many days `day` (a midnight) is before today: 0 is today. */
export function daysAgo(day: number, now = Date.now()): number {
  const today = new Date(now).setHours(0, 0, 0, 0);
  // A day that changes the clock has 23 or 25 hours.
  return Math.round((today - day) / 86_400_000);
}

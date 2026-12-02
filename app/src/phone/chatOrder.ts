// How the phone arranges its list of conversations: as the computer's
// sidebar does (spec 15.1, 28.12). The Maker first, on its own; then the
// assistants together (spec 46.7); then the crews in the owner's order (a
// crew it does not name goes last, by name); in each group its agents in
// the order they were made. From a computer older than this, which sends no
// order nor dates, the list stays as it came: crews by name, agents by their
// last activity.

import type { ChatLine, PhoneCrew } from "../lib/protocol.gen";

export interface ChatGroup {
  /** The crew's name; the key of the group and of its chip. */
  name: string;
  lines: ChatLine[];
}

/** Whether the line is the Maker's, which the computer lists on its own. */
export function isMaker(line: ChatLine, marks: Record<string, PhoneCrew>): boolean {
  return line.crewId !== undefined && marks[line.crewId]?.maker === true;
}

/** Whether the line is an assistant's, alone in a hidden crew (spec 46.2). */
export function isAssistant(line: ChatLine, marks: Record<string, PhoneCrew>): boolean {
  return line.crewId !== undefined && marks[line.crewId]?.assistant === true;
}

/** The lines with every assistant's under `label`, as one group of the list. */
export function withAssistants(
  chats: ChatLine[],
  marks: Record<string, PhoneCrew>,
  label: string,
): ChatLine[] {
  return chats.map((line) => (isAssistant(line, marks) ? { ...line, crew: label } : line));
}

function rankOf(order: readonly string[]): (line: ChatLine) => number {
  const ranks = new Map(order.map((id, index) => [id, index]));
  return (line) => (line.crewId === undefined ? -1 : (ranks.get(line.crewId) ?? -1));
}

/** The crews' names in the owner's order, without the Maker's. */
export function crewNames(
  chats: ChatLine[],
  marks: Record<string, PhoneCrew>,
  order: readonly string[],
): string[] {
  const rank = rankOf(order);
  const firstOf = new Map<string, ChatLine>();
  for (const line of chats) {
    if (!isMaker(line, marks) && !firstOf.has(line.crew)) {
      firstOf.set(line.crew, line);
    }
  }
  return [...firstOf.entries()]
    .sort(([nameA, a], [nameB, b]) => {
      // The assistants come before the crews, as on the computer.
      const [aloneA, aloneB] = [isAssistant(a, marks), isAssistant(b, marks)];
      if (aloneA !== aloneB) {
        return aloneA ? -1 : 1;
      }
      const [rankA, rankB] = [rank(a), rank(b)];
      if (rankA >= 0 && rankB >= 0) {
        return rankA - rankB;
      }
      if (rankA >= 0 || rankB >= 0) {
        return rankA >= 0 ? -1 : 1;
      }
      return nameA.localeCompare(nameB);
    })
    .map(([name]) => name);
}

/** A crew's agents in the order they were made; as they came without dates. */
function byCreation(lines: ChatLine[]): ChatLine[] {
  if (lines.some((line) => line.createdAt === undefined)) {
    return lines;
  }
  return [...lines].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
}

/** The Maker's lines, and the crews' groups, as the computer shows them. */
export function arranged(
  chats: ChatLine[],
  marks: Record<string, PhoneCrew>,
  order: readonly string[],
): { maker: ChatLine[]; groups: ChatGroup[] } {
  const maker = chats.filter((line) => isMaker(line, marks));
  const groups = crewNames(chats, marks, order).map((name) => ({
    name,
    lines: byCreation(chats.filter((line) => line.crew === name && !isMaker(line, marks))),
  }));
  return { maker, groups };
}

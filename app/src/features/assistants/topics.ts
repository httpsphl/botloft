// Conversations by subject with the main assistant (spec 49.9): a few ready
// names for a new conversation, so building crews, the agenda and the bills
// each keep their own thread. A conversation is of a subject while it keeps
// that subject's name.

import { CalendarDays, Hammer, type LucideIcon, Search, Wallet } from "lucide-react";
import type { Messages } from "../../i18n";
import type { Conversation } from "../../lib/protocol.gen";

export type TopicId = keyof Messages["assistants"]["topics"]["list"];

export const TOPICS: { id: TopicId; icon: LucideIcon }[] = [
  { id: "build", icon: Hammer },
  { id: "agenda", icon: CalendarDays },
  { id: "money", icon: Wallet },
  { id: "research", icon: Search },
];

/** The subject of `conversation`, by the name it has. */
export function topicOf(
  conversation: Conversation | null | undefined,
  words: Messages["assistants"]["topics"],
): TopicId | null {
  if (!conversation || conversation.main || !conversation.title) {
    return null;
  }
  const found = TOPICS.find((topic) => words.list[topic.id].title === conversation.title);
  return found?.id ?? null;
}

// For tests: a conversation by subject left open in an agent's chat
// (spec 40.7), and which conversation the chat shows afterwards.

import { mainConversationOf } from "../lib/conversations";
import type { FakeBotloft } from "../lib/fake";
import type { BotId, ConversationId } from "../lib/protocol.gen";

/** Where the app remembers each agent's open conversation (`store/conversations.ts`). */
const OPEN_KEY = "botloft.conversations";

/** A second conversation of `botId`, left open: call it before the app starts. */
export async function leaveSubjectOpen(fake: FakeBotloft, botId: BotId): Promise<ConversationId> {
  const made = await fake.call("conversations.create", { botId });
  localStorage.setItem(OPEN_KEY, JSON.stringify({ [botId]: made.id }));
  return made.id;
}

/** The conversation `botId`'s chat shows, as the app remembers it. */
export function shownConversation(botId: BotId): ConversationId | undefined {
  const open = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}") as Record<BotId, string>;
  return open[botId];
}

/** Whether `botId`'s chat shows its main conversation. */
export function mainShown(botId: BotId): boolean {
  return (shownConversation(botId) ?? mainConversationOf(botId)) === mainConversationOf(botId);
}

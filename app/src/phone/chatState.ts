// What the phone keeps of its conversations (spec 28.12): the list and the
// open chat, in memory only.

import type { ChatLine, PhoneCrew, PhoneItem, TodoItem } from "../lib/protocol.gen";
import type { Pending } from "./sending";

/** The open conversation. */
export interface Convo {
  botId: string;
  /** Which of the bot's conversations (spec 40); its main one at first. */
  conversationId: string;
  /** Oldest first. */
  items: PhoneItem[];
  /** There are older items than these. */
  more: boolean;
  loaded: boolean;
  /** Older items are on their way. */
  older: boolean;
  /** The reply the bot is writing now, whole. */
  live: string;
  working: boolean;
  pending: Pending[];
  /** The agent's list of steps as it works (spec 45.2); empty when none. */
  todos: TodoItem[];
  /** The search's hit it was opened at (spec 28.18): it opens from there. */
  target?: string;
}

/** The part of the phone's state that is about conversations. */
export interface ChatPart {
  /** The list, the newest activity first. */
  chats: ChatLine[];
  chatsLoaded: boolean;
  convo: Convo | null;
  /** The last reply the owner has seen, by bot. */
  seen: Record<string, number>;
  /** Each crew's mark, by crew id (spec 43.6). */
  marks: Record<string, PhoneCrew>;
  /** The crews in the owner's order, as on the computer (spec 15.1). */
  crewOrder: string[];
  /** The owner's main assistant (spec 49.1), first in the list. */
  mainBotId: string | null;
}

export const noChats: ChatPart = {
  chats: [],
  chatsLoaded: false,
  convo: null,
  seen: {},
  marks: {},
  crewOrder: [],
  mainBotId: null,
};

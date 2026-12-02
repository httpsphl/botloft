// Each agent's toy on the phone (spec 44, 28.12): its shape and what it
// wears come with its line in the list of conversations, so a screen that
// only knows the agent's id (a request's card, a shortcut) finds them here.

import { createContext, useContext } from "react";
import type { ChatLine } from "../lib/protocol.gen";

export const ChatLooks = createContext<readonly ChatLine[]>([]);

/** The agent's line in the list, if the phone has it. */
export function useChatLine(botId: string | undefined): ChatLine | undefined {
  const lines = useContext(ChatLooks);
  return botId === undefined ? undefined : lines.find((line) => line.botId === botId);
}

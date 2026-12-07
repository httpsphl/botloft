// Starts that belong to no subject (an item of News, an idea, something to
// follow: spec 49.3-49.5) go to the agent's main conversation, so the chat
// they lead to must show that one, not the subject left open (spec 40.7).

import { useCallback } from "react";
import { mainConversationOf } from "../../lib/conversations";
import type { BotId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

/** Makes `botId`'s main conversation the one its chat shows. */
export function useOpenMain(botId: BotId): () => void {
  const openConversation = useApp((state) => state.openConversation);
  return useCallback(
    () => openConversation(botId, mainConversationOf(botId)),
    [openConversation, botId],
  );
}

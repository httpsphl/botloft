// The main assistant's tab for building crews (spec 49.9): its "Build crews"
// conversation, under a tab of its own beside News. The tab is that
// conversation: opening it from the conversations menu selects the tab too,
// and leaving the tab goes back to the conversation the owner was in.

import { useRef } from "react";
import { useT } from "../../i18n";
import { mainConversationOf } from "../../lib/conversations";
import type { BotId, ConversationId } from "../../lib/protocol.gen";
import { useApp, useAppStore } from "../../store/context";
import { conversationOf, openConversationOf } from "../../store/conversations";
import { attempt } from "../../ui/toast";
import type { Pane } from "../bots/useBotTabs";
import { topicOf } from "./topics";
import { useIsMain } from "./useMain";

/** The conversation each agent's chat was on before its build tab opened. */
const before = new Map<BotId, ConversationId>();

/** Whether the main assistant's chat is on its conversation for building crews. */
export function useBuilding(botId: BotId): boolean {
  const words = useT().assistants.topics;
  const main = useIsMain(botId);
  const topic = useApp((state) => topicOf(conversationOf(state, botId), words));
  return main && topic === "build";
}

/**
 * What a click on one of the agent's tabs does: the build tab opens the
 * conversation for building crews, made the first time; the chat tab, from
 * there, goes back to the conversation that was open before.
 */
export function useChoosePane(botId: BotId, setPane: (pane: Pane) => void): (pane: Pane) => void {
  const t = useT();
  const title = t.assistants.topics.list.build.title;
  const store = useAppStore();
  const building = useBuilding(botId);
  // Two quick clicks must not make two conversations.
  const making = useRef(false);

  const toBuild = async () => {
    if (making.current) {
      return;
    }
    making.current = true;
    try {
      const state = store.getState();
      const current = openConversationOf(state, botId);
      if (!building) {
        before.set(botId, current);
      }
      // Its list may not be read yet: never make a second one for that.
      if (!state.conversations[botId]) {
        await attempt(t.conversations.newFailed, () => state.loadConversations(botId));
      }
      const list = store.getState().conversations[botId] ?? [];
      const there = list.find((each) => !each.main && each.title === title);
      if (there) {
        store.getState().openConversation(botId, there.id);
      } else {
        await attempt(t.conversations.newFailed, () =>
          store.getState().newConversation(botId, title),
        );
      }
      setPane("chat");
    } finally {
      making.current = false;
    }
  };

  return (pane) => {
    if (pane === "build") {
      void toBuild();
      return;
    }
    if (pane === "chat" && building) {
      const list = store.getState().conversations[botId] ?? [];
      const back = before.get(botId);
      const known = back !== undefined && list.some((each) => each.id === back);
      store.getState().openConversation(botId, known ? back : mainConversationOf(botId));
    }
    setPane(pane);
  };
}

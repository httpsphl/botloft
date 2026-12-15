// "Export…" on a conversation (spec 40.9), from the chat's header, the
// sidebar and the archived list: one export of a conversation at a time,
// shown as working wherever it is offered. A cancelled Save dialog says
// nothing; a failure says what happened.

import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useT } from "../../i18n";
import type { Bot, ConversationId } from "../../lib/protocol.gen";
import { useApi, useAppStore, useHost } from "../../store/context";
import { notify, notifyError, working } from "../../ui/toast";
import { exportConversation } from "./exportConversation";

/** The conversations being saved right now, in any part of the window. */
const running = createStore<{ ids: ConversationId[] }>(() => ({ ids: [] }));

function setRunning(id: ConversationId, on: boolean): void {
  running.setState((state) => ({
    ids: on ? [...state.ids, id] : state.ids.filter((each) => each !== id),
  }));
}

export interface ExportTarget {
  id: ConversationId;
  /** As the app shows it: "Main", its title or "New conversation". */
  title: string;
}

export function useExportConversation(bot: Bot) {
  const t = useT();
  const api = useApi();
  const host = useHost();
  const store = useAppStore();
  const ids = useStore(running, (state) => state.ids);

  const run = async (target: ExportTarget) => {
    if (running.getState().ids.includes(target.id)) {
      return;
    }
    setRunning(target.id, true);
    const state = store.getState();
    const words = t.conversations;
    // Seen and read aloud wherever it started: the menu that started it is closed.
    const stopWorking = working(words.exporting);
    try {
      const saved = await exportConversation(api, host, bot.id, target.id, {
        agent: bot.name,
        title: target.title,
        botName: (id) => store.getState().bots[id]?.name,
        routineName: (id) => store.getState().routines[id]?.name,
        words: t,
        // Unknown settings count as forgetting: the file says only what is kept.
        forgets: (state.settings?.historyDays ?? 1) !== 0,
      });
      stopWorking();
      // The owner may have renamed the file in the dialog: no name here.
      if (saved) {
        notify(words.exported);
      }
    } catch (failure) {
      stopWorking();
      notifyError(words.exportFailed, failure);
    } finally {
      setRunning(target.id, false);
    }
  };

  return {
    busy: (id: ConversationId) => ids.includes(id),
    run: (target: ExportTarget) => void run(target),
  };
}

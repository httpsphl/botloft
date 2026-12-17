// The tabs of a bot's page and which one shows. News comes right after the
// chat on the main assistant's page, and on that of an agent that still has
// items from when it was the main one (spec 49.5). Building crews comes
// next, only for the main assistant: it is its conversation for that, so
// the tab shows whenever the chat is on it (spec 49.9). Ideas is only on
// the main assistant's page (spec 49.3); Following is there too, and on the
// page of an agent that still follows something from when it was the main
// one (spec 49.4), so what it checks is never out of sight. Routines is
// last, on every page.

import { useEffect } from "react";
import { useT } from "../../i18n";
import type { BotId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import type { Tab } from "../../ui/Tabs";
import { useBuilding } from "../assistants/useBuildTab";
import { useIsMain } from "../assistants/useMain";
import { useHasNews, useUnreadCount } from "../news/selectors";
import { useFollows, useListedRoutines, useOpenTrackerCount } from "../trackers/selectors";

export type Pane = "chat" | "news" | "build" | "routines" | "ideas" | "trackers";

/** A tab's label with how many are in it, when any. */
function counted(label: string, count: number): string {
  return count > 0 ? `${label} (${count})` : label;
}

export function useBotTabs(botId: BotId, chosen: Pane): { tabs: Tab<Pane>[]; pane: Pane } {
  const t = useT();
  const main = useIsMain(botId);
  const routines = useListedRoutines(botId).length;
  const following = useOpenTrackerCount(botId);
  const follows = useFollows(botId) || main;
  const news = useHasNews(botId);
  const unread = useUnreadCount(botId);
  const building = useBuilding(botId);
  const tabs: Tab<Pane>[] = [
    { id: "chat", label: t.routines.chatTab },
    ...(news ? [{ id: "news" as const, label: counted(t.news.tab, unread) }] : []),
    ...(main ? [{ id: "build" as const, label: t.assistants.topics.list.build.title }] : []),
    ...(main ? [{ id: "ideas" as const, label: t.ideas.tab }] : []),
    ...(follows ? [{ id: "trackers" as const, label: counted(t.trackers.tab, following) }] : []),
    { id: "routines", label: counted(t.routines.tab, routines) },
  ];
  const gone =
    (chosen === "ideas" && !main) ||
    (chosen === "build" && !main) ||
    (chosen === "trackers" && !follows) ||
    (chosen === "news" && !news);
  // The chat on the conversation for building crews is that tab.
  const pane = gone ? "chat" : chosen === "chat" && building ? "build" : chosen;
  return { tabs, pane };
}

/**
 * Opening the chat at one of its items (`openAt`), from another tab of the
 * same page, goes to the chat: a run of a routine from Routines.
 */
export function useChatWhenOpenedAt(botId: BotId, setPane: (pane: Pane) => void): void {
  const focus = useApp((state) => state.focus);
  useEffect(() => {
    if (focus?.botId === botId) {
      setPane("chat");
    }
  }, [focus, botId, setPane]);
}

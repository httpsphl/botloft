// The tabs of a bot's page and which one shows. News comes right after the
// chat on the main assistant's page, and on that of an agent that still has
// items from when it was the main one (spec 49.5). Ideas is only on the main
// assistant's page (spec 49.3); Following is there too, and on the page of
// an agent that still follows something from when it was the main one
// (spec 49.4), so what it checks is never out of sight.

import { useT } from "../../i18n";
import type { BotId } from "../../lib/protocol.gen";
import type { Tab } from "../../ui/Tabs";
import { useIsMain } from "../assistants/useMain";
import { useHasNews, useUnreadCount } from "../news/selectors";
import { useFollows, useListedRoutines, useOpenTrackerCount } from "../trackers/selectors";

export type Pane = "chat" | "news" | "routines" | "ideas" | "trackers";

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
  const tabs: Tab<Pane>[] = [
    { id: "chat", label: t.routines.chatTab },
    ...(news ? [{ id: "news" as const, label: counted(t.news.tab, unread) }] : []),
    { id: "routines", label: counted(t.routines.tab, routines) },
    ...(main ? [{ id: "ideas" as const, label: t.ideas.tab }] : []),
    ...(follows ? [{ id: "trackers" as const, label: counted(t.trackers.tab, following) }] : []),
  ];
  const gone =
    (chosen === "ideas" && !main) ||
    (chosen === "trackers" && !follows) ||
    (chosen === "news" && !news);
  const pane = gone ? "chat" : chosen;
  return { tabs, pane };
}

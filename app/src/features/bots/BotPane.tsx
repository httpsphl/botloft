// The pane that shows under an agent's tabs. The chat comes from the page
// (it needs the panels' providers); the others need only the agent and a way
// back to the chat.

import type { ReactNode } from "react";
import type { Bot, ChatItem } from "../../lib/protocol.gen";
import { useOpenMain } from "../conversations/useOpenMain";
import { IdeasPane } from "../ideas/IdeasPane";
import { NewsPane } from "../news/NewsPane";
import { BotRoutines } from "../routines/RoutineList";
import { openTrackerOnArrival } from "../trackers/arrival";
import { FollowingPane } from "../trackers/FollowingPane";
import type { Pane } from "./useBotTabs";

export function BotPane({
  pane,
  bot,
  chat,
  onPane,
  onDocument,
}: {
  pane: Pane;
  bot: Bot;
  chat: ReactNode;
  onPane(pane: Pane): void;
  /** Opens a document beside the chat. */
  onDocument(item: ChatItem): void;
}) {
  const openMain = useOpenMain(bot.id);
  // What these tabs start belongs to no subject: it goes to the main
  // conversation, and the chat shows that one (spec 49.3-49.5).
  const toMainChat = () => {
    openMain();
    onPane("chat");
  };
  switch (pane) {
    case "chat":
    case "build":
      return chat;
    case "ideas":
      return <IdeasPane bot={bot} onSent={toMainChat} />;
    case "trackers":
      return <FollowingPane bot={bot} onChat={toMainChat} />;
    case "news":
      return (
        <NewsPane
          key={bot.id}
          bot={bot}
          onChat={toMainChat}
          onFollowing={(trackerId) => {
            // The tab remounts the pane, so the id waits outside it.
            openTrackerOnArrival(trackerId);
            onPane("trackers");
          }}
          onOpenDocument={onDocument}
        />
      );
    default:
      return <BotRoutines bot={bot} />;
  }
}

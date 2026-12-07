// The main assistant's own screen on the phone (spec 49.6): its chat, with
// its News, Following and Ideas a tap away, as on its page on the computer.
// Whatever starts from a tab goes to the chat as the owner's own message.

import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { ChatView, type Draft } from "./ChatView";
import { FollowingPanel } from "./FollowingPanel";
import { IdeasPanel } from "./IdeasPanel";
import { NewsPanel } from "./NewsPanel";
import type { PhoneApi, PhoneState } from "./phoneApi";

export type MainTab = "chat" | "news" | "following" | "ideas";

export function MainScreen({
  api,
  state,
  back,
}: {
  api: PhoneApi;
  state: PhoneState;
  back(): void;
}) {
  const words = useT();
  const [tab, setTab] = useState<MainTab>("chat");
  const [draft, setDraft] = useState<Draft>();
  /** The tracker opened from a news item ("See in Following"). */
  const [opened, setOpened] = useState<string | null>(null);
  const botId = state.convo?.botId ?? null;
  const name = state.chats.find((line) => line.botId === botId)?.name ?? "";

  useEffect(() => {
    if (botId) {
      void api.openMain(botId);
    }
  }, [api, botId]);

  const send = async (text: string): Promise<boolean> => {
    const sent = await api.write(text);
    if (sent) {
      setTab("chat");
    }
    return sent;
  };
  const talkAbout = (text: string) => {
    setDraft({ text, at: Date.now() });
    setTab("chat");
  };
  const shared = { api, state, name, send };

  const unread = state.posts.filter((post) => post.readAt === null).length;
  const following = state.trackers.filter((tracker) => tracker.state !== "done").length;
  const tabs: [MainTab, string][] = [
    ["chat", words.routines.chatTab],
    ["news", counted(words.news.tab, unread)],
    ["following", counted(words.trackers.tab, following)],
    ["ideas", words.ideas.tab],
  ];

  const panel =
    tab === "news" ? (
      <NewsPanel
        {...shared}
        talkAbout={(title) => talkAbout(words.news.item.about(title))}
        seeTracker={(id) => {
          setOpened(id);
          setTab("following");
        }}
      />
    ) : tab === "following" ? (
      <FollowingPanel
        {...shared}
        opened={opened}
        setOpened={setOpened}
        toChat={() => setTab("chat")}
      />
    ) : tab === "ideas" ? (
      <IdeasPanel {...shared} />
    ) : undefined;

  return (
    <ChatView
      api={api}
      state={state}
      back={back}
      draft={draft}
      panel={panel}
      top={
        <div
          role="tablist"
          aria-label={words.phoneMain.tabsLabel(name)}
          className="-mx-4 flex gap-1 overflow-x-auto px-4"
        >
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex h-11 flex-none items-center rounded-full px-4 font-medium text-sm transition-colors ${tab === id ? "bg-ink text-canvas" : "bg-bubble text-ink-soft"}`}
            >
              {label}
            </button>
          ))}
        </div>
      }
    />
  );
}

function counted(label: string, count: number): string {
  return count > 0 ? `${label} (${count})` : label;
}

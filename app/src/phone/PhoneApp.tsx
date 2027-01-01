// The phone's page once it is connected (spec 28.7): tabs along the bottom
// (Home, Chats, Routines with a computer that lists them, More), the search
// at the top of Chats, a chat on top of them when one is open, the phone's
// back closing whatever is on top, and a word when a request arrives.

import { AlarmClock, House, MessageCircle, MoreHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "../i18n";
import { SearchField, SearchResults, useChatSearch } from "./ChatSearch";
import { ChatsList, CrewChips, isUnread } from "./ChatsList";
import { ChatView } from "./ChatView";
import { ChatLooks } from "./chatLooks";
import { failureOf } from "./FailedRuns";
import { HomeTab } from "./HomeTab";
import { can } from "./hello";
import { MainScreen } from "./MainScreen";
import { MoreTab } from "./MoreTab";
import { NewButton } from "./NewButton";
import type { LockApi } from "./PinSettings";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { PowersProvider } from "./powers";
import { RoutinesTab } from "./RoutinesTab";
import { Suggestion } from "./Suggestion";
import { Shell } from "./screen";
import { PullRefresh } from "./shell/PullRefresh";
import { Stack } from "./shell/Stack";
import { StatusStrip } from "./shell/StatusStrip";
import { TabBar } from "./shell/TabBar";
import { RequestToast } from "./shell/Toast";
import { NavProvider, useStep } from "./shell/useStep";
import { useFreshHome } from "./useFreshHome";

export type PhoneTab = "home" | "chats" | "routines" | "more";

/** Where the page starts (a preview opens a screen at once). */
export interface Start {
  tab?: PhoneTab;
  crew?: string;
}

export function usePhone(api: PhoneApi) {
  return useSyncExternalStore(api.subscribe, api.getState);
}

export function PhoneApp({
  api,
  onGone,
  lock,
  start = {},
}: {
  api: PhoneApi;
  onGone?(): void;
  /** The PIN (spec 28.13); without it the page offers none. */
  lock?: LockApi;
  start?: Start;
}) {
  const state = usePhone(api);
  return (
    <NavProvider>
      {/* Each agent's toy comes with its line in the list (chatLooks.ts). */}
      <ChatLooks.Provider value={state.chats}>
        <PowersProvider app={state.computerApp} lock={lock} onGone={onGone}>
          <PhoneScreens
            api={api}
            state={state}
            start={start}
            {...(onGone ? { onGone } : {})}
            {...(lock ? { lock } : {})}
          />
        </PowersProvider>
      </ChatLooks.Provider>
    </NavProvider>
  );
}

function PhoneScreens({
  api,
  state,
  start,
  onGone,
  lock,
}: {
  api: PhoneApi;
  state: PhoneState;
  start: Start;
  onGone?(): void;
  lock?: LockApi;
}) {
  const t = useT().phone;
  const [tab, setTab] = useState<PhoneTab>(start.tab ?? "home");
  const [crew, setCrew] = useState<string | null>(start.crew ?? null);
  const chatOpen = state.convo !== null;
  const closeChat = () => void api.closeChat();
  useStep(chatOpen, closeChat);
  useFreshHome(api, state, tab === "home" && !chatOpen);
  // Kept here, so the hits are still there when the chat opened at one closes.
  const search = useChatSearch(api);

  // Each tab comes back where it was; the tab already open goes to its top.
  const places = useRef<Partial<Record<PhoneTab, number>>>({});
  const pick = (next: PhoneTab) => {
    places.current[tab] = next === tab ? 0 : window.scrollY;
    setTab(next);
  };
  useLayoutEffect(() => {
    window.scrollTo?.({ top: places.current[tab] ?? 0 });
  }, [tab]);

  if (state.session !== "ok") {
    return (
      <Shell>
        <div className="flex flex-col gap-4 pt-10">
          <h1 className="font-semibold text-xl">
            {state.session === "revoked" ? t.cut.revokedTitle : t.cut.leftTitle}
          </h1>
          <p className="text-ink-soft">{t.cut.body}</p>
          <PhoneButton
            look="primary"
            onClick={() => void api.disconnect().then(() => onGone?.())}
            className="flex-none"
          >
            {t.cut.ok}
          </PhoneButton>
        </div>
      </Shell>
    );
  }

  const failures = state.chats.filter((line) => failureOf(line, state.seen) !== null).length;
  const waiting = state.approvals.length + state.questions.length + failures;
  const news = state.chats.some((line) => isUnread(line, state.seen));
  // The tab comes with a computer that lists the routines (spec 28.17).
  // Those kept from Claude's cloud bring it with the computer off (54.8).
  const lists = can(state, "routines");
  const routinesOn = lists || state.keptCloud.length > 0;
  const openChat = (botId: string) => void api.openChat(botId);
  // With a computer that searches (spec 28.18), the hits take the list's place.
  const searchOn = can(state, "search");
  const searching = searchOn && search.on;
  const convo = state.convo;
  const top = convo && {
    key: convo.botId,
    node: (
      <Shell>
        {/* The main assistant's chat comes with its tabs (spec 49.6). */}
        {convo.botId === state.mainBotId ? (
          <MainScreen api={api} state={state} back={closeChat} />
        ) : (
          <ChatView api={api} state={state} back={closeChat} />
        )}
      </Shell>
    ),
  };

  const root = (
    <Shell tabs>
      <PullRefresh on={!chatOpen && tab !== "more"} refresh={api.refresh} />
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 bg-panel px-4 pt-1 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h1 className="py-1 font-semibold text-xl">{t.tabs[tab]}</h1>
          {(tab === "chats" || (tab === "routines" && lists)) && (
            <NewButton api={api} state={state} tab={tab} crew={crew} />
          )}
        </div>
        {tab === "chats" && searchOn && <SearchField search={search} />}
        {tab === "chats" && !searching && (
          <CrewChips
            chats={state.chats}
            seen={state.seen}
            marks={state.marks}
            order={state.crewOrder}
            crew={crew}
            pick={setCrew}
          />
        )}
      </div>
      <StatusStrip state={state} />
      {tab === "home" && <Suggestion api={api} lock={lock} openMore={() => pick("more")} />}

      {tab === "chats" && searching && (
        <SearchResults
          search={search}
          chats={state.chats}
          marks={state.marks}
          open={(hit) => void api.openChat(hit.botId, hit.conversationId, hit.itemId)}
        />
      )}
      {tab === "chats" && !searching && (
        <ChatsList
          chats={state.chats}
          loaded={state.chatsLoaded}
          seen={state.seen}
          marks={state.marks}
          order={state.crewOrder}
          main={state.mainBotId}
          crew={crew}
          open={openChat}
        />
      )}
      {/* Kept while hidden, so a note half written on a card is still there. */}
      <div className={tab === "home" ? "contents" : undefined} hidden={tab !== "home"}>
        <HomeTab api={api} state={state} waiting={waiting} open={openChat} />
      </div>
      {tab === "routines" && routinesOn && <RoutinesTab api={api} state={state} />}
      {tab === "more" && (
        <MoreTab api={api} name={state.name} lock={lock} computer={state.computerApp} />
      )}

      <TabBar
        label={t.tabs.label}
        on={tab}
        pick={pick}
        tabs={[
          {
            id: "home",
            label: t.tabs.home,
            icon: House,
            mark: waiting > 0 && (
              <span className="min-w-4 rounded-full bg-work px-1 text-[10px] text-canvas leading-4">
                {waiting}
              </span>
            ),
          },
          {
            id: "chats",
            label: t.tabs.chats,
            icon: MessageCircle,
            mark: news && (
              <span
                role="img"
                aria-label={t.tabs.newReply}
                className="inline-block h-2 w-2 rounded-full bg-work"
              />
            ),
          },
          ...(routinesOn
            ? [{ id: "routines" as const, label: t.tabs.routines, icon: AlarmClock }]
            : []),
          { id: "more", label: t.tabs.more, icon: MoreHorizontal },
        ]}
      />
    </Shell>
  );

  return (
    <>
      <Stack root={root} top={top} back={closeChat} />
      <RequestToast
        state={state}
        away={tab !== "home" || chatOpen}
        go={() => {
          if (chatOpen) {
            closeChat();
          }
          pick("home");
        }}
      />
    </>
  );
}

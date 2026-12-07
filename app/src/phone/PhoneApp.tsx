// The phone's page once it is connected (spec 28.7): what waits for the
// owner, oldest first, and a small screen about this phone.

import { Settings } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import { ChatsList, CrewChips, isUnread } from "./ChatsList";
import { ChatView } from "./ChatView";
import { ChatLooks } from "./chatLooks";
import { failureOf } from "./FailedRuns";
import { HomeTab } from "./HomeTab";
import { MainScreen } from "./MainScreen";
import { Notices } from "./NoticesControl";
import { type LockApi, PinNudge } from "./PinSettings";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { needsHomeScreen, Shell, useBackGesture } from "./screen";
import { ThisPhone } from "./ThisPhone";
import { useFreshHome } from "./useFreshHome";

/** Where the page starts (a preview opens a screen at once). */
export interface Start {
  tab?: "home" | "chats";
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
    // Each agent's toy comes with its line in the list (chatLooks.ts).
    <ChatLooks.Provider value={state.chats}>
      <PhoneScreens
        api={api}
        state={state}
        start={start}
        {...(onGone ? { onGone } : {})}
        {...(lock ? { lock } : {})}
      />
    </ChatLooks.Provider>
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
  state: ReturnType<typeof usePhone>;
  start: Start;
  onGone?(): void;
  lock?: LockApi;
}) {
  const t = useT().phone;
  const [view, setView] = useState<"inbox" | "phone">("inbox");
  const [tab, setTab] = useState<"home" | "chats">(start.tab ?? "home");
  const [crew, setCrew] = useState<string | null>(start.crew ?? null);
  useBackGesture(state.convo !== null, () => void api.closeChat());
  useBackGesture(view === "phone", () => setView("inbox"));
  useFreshHome(api, state, tab === "home" && view === "inbox" && state.convo === null);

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
  if (view === "phone") {
    return <ThisPhone api={api} name={state.name} lock={lock} back={() => setView("inbox")} />;
  }

  if (state.convo) {
    return (
      <Shell>
        {/* The main assistant's chat comes with its tabs (spec 49.6). */}
        {state.convo.botId === state.mainBotId ? (
          <MainScreen api={api} state={state} back={() => void api.closeChat()} />
        ) : (
          <ChatView api={api} state={state} back={() => void api.closeChat()} />
        )}
      </Shell>
    );
  }

  const failures = state.chats.filter((line) => failureOf(line, state.seen) !== null).length;
  const waiting = state.approvals.length + state.questions.length + failures;
  const news = state.chats.some((line) => isUnread(line, state.seen));
  return (
    <Shell>
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 bg-panel px-4 pt-1 pb-2">
        <header className="flex items-center justify-between gap-3 py-1">
          <h1 className="font-semibold text-xl">{tab === "chats" ? t.tabs.chats : t.tabs.home}</h1>
          <button
            type="button"
            aria-label={t.inbox.thisPhone}
            onClick={() => setView("phone")}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
          >
            <Settings aria-hidden size={20} />
          </button>
        </header>

        <div role="tablist" className="flex gap-1 rounded-full bg-bubble p-1">
          <Tab on={tab === "home"} pick={() => setTab("home")}>
            {t.tabs.home}
            {waiting > 0 && ` (${waiting})`}
          </Tab>
          <Tab on={tab === "chats"} pick={() => setTab("chats")}>
            {t.tabs.chats}
            {news && (
              <span
                role="img"
                aria-label={t.tabs.newReply}
                className="ml-2 inline-block h-2.5 w-2.5 rounded-full bg-work"
              />
            )}
          </Tab>
        </div>
        {tab === "chats" && (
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

      {state.computer === "offline" && <Callout tone="warn" title={t.inbox.computerOff} />}
      {state.link !== "online" && <Callout tone="info" title={t.inbox.noConnection} />}
      {needsHomeScreen() && <Callout tone="info" title={t.settings.install} />}
      <Notices api={api} invite />
      {lock && <PinNudge lock={lock} open={() => setView("phone")} />}

      {tab === "chats" && (
        <ChatsList
          chats={state.chats}
          loaded={state.chatsLoaded}
          seen={state.seen}
          marks={state.marks}
          order={state.crewOrder}
          main={state.mainBotId}
          crew={crew}
          open={(botId) => void api.openChat(botId)}
        />
      )}

      {/* Kept while hidden, so a note half written on a card is still there. */}
      <div className={tab === "home" ? "contents" : undefined} hidden={tab !== "home"}>
        <HomeTab
          api={api}
          state={state}
          waiting={waiting}
          open={(botId) => {
            setTab("chats");
            void api.openChat(botId);
          }}
        />
      </div>
    </Shell>
  );
}

function Tab({ on, pick, children }: { on: boolean; pick(): void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={pick}
      className={`inline-flex h-11 flex-1 items-center justify-center rounded-full font-medium text-base transition-colors ${on ? "bg-ink text-canvas" : "text-ink-soft"}`}
    >
      {children}
    </button>
  );
}

// The connected app: title bar, crews on the left, the selection on the
// right.

import { ChevronRight, LoaderCircle, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { AccountGate } from "../features/account/gate/AccountGate";
import { useAccountGate } from "../features/account/gate/useAccountGate";
import { SettingsPage } from "../features/account/SettingsPage";
import { useSettingsKey } from "../features/account/settingsKey";
import { AssistantsMark } from "../features/assistants/AssistantsEntry";
import { AssistantsView } from "../features/assistants/AssistantsView";
import { BotAvatar } from "../features/bots/BotAvatar";
import { BotView } from "../features/bots/BotView";
import { CrewMark } from "../features/crews/CrewMark";
import { CrewView } from "../features/crews/CrewView";
import { Sidebar } from "../features/crews/Sidebar";
import { AwayNotice } from "../features/desktop/AwayNotice";
import { useLocaleToDaemon } from "../features/desktop/useLocaleToDaemon";
import { HomeView } from "../features/home/HomeView";
import { PendingProvider } from "../features/home/pending";
import { LinksPage } from "../features/links/LinksPage";
import { FailedDeliveries } from "../features/messages/FailedDeliveries";
import { ClaudeCodeHelp } from "../features/onboarding/ClaudeCodeHelp";
import { Welcome } from "../features/onboarding/Welcome";
import { RoutinesPage } from "../features/routines/RoutinesPage";
import { SearchPage } from "../features/search/SearchPage";
import { useSearchKey } from "../features/search/searchKey";
import { UpdateButton } from "../features/updates/UpdateButton";
import { useT } from "../i18n";
import { crewList, makerBot } from "../store/app";
import { assistantList, isSolo } from "../store/assistants";
import { useApp } from "../store/context";
import { Callout } from "../ui/Callout";
import { useBotAlerts } from "./alerts";
import { useAttentionMark } from "./attention";
import { ClaudeSignInNotice } from "./ClaudeSignInNotice";
import { useFolderNotices } from "./folders";
import { Rail } from "./Rail";
import { useRoutineAlerts } from "./routineAlerts";
import { SidebarSlot, SidebarToggle } from "./sidebarToggle";
import { useOpenAtSignIn } from "./signIn";
import { useAppSounds } from "./sounds";
import { TitleBar } from "./TitleBar";
import { useTray } from "./tray";

export function Workspace() {
  const t = useT();
  useLocaleToDaemon();
  const loaded = useApp((state) => state.loaded);
  const loadError = useApp((state) => state.loadError);
  // An assistant is a place of the owner's too (spec 46.5).
  const hasCrews = useApp((state) => crewList(state).length > 0 || assistantList(state).length > 0);
  // Before the first crew, the Maker's chat opens in place of the welcome.
  const makerOpen = useApp(
    (state) => state.selectedBotId !== null && makerBot(state)?.id === state.selectedBotId,
  );
  const page = useApp((state) => state.page);
  // Claude Code missing or signed out only matters to bots that run on it.
  const needsClaude = useApp((state) => {
    const bots = Object.values(state.bots);
    return bots.length === 0 || bots.some((bot) => bot.agent === "claude");
  });
  const runtimeError = useApp((state) =>
    needsClaude ? (state.system?.runtimeError ?? null) : null,
  );
  const signedOut = useApp((state) => needsClaude && state.system?.claudeSignedIn === false);
  useAttentionMark();
  useTray();
  useBotAlerts();
  useRoutineAlerts();
  useAppSounds();
  useFolderNotices();
  useOpenAtSignIn();
  useSearchKey();
  useSettingsKey();

  const gate = useAccountGate();

  let main: ReactNode;
  if (loadError) {
    main = (
      <div className="p-6">
        <Callout tone="danger" title={t.shell.loadFailed}>
          {loadError}
        </Callout>
      </div>
    );
  } else if (!loaded) {
    // While the first read arrives: said only after a moment, so a quick
    // start does not blink.
    main = (
      <div className="grid flex-1 place-items-center">
        <p
          role="status"
          className="flex animate-fade items-center gap-2 text-muted text-sm [animation-delay:400ms]"
        >
          <LoaderCircle aria-hidden size={16} className="animate-spin" />
          {t.onboarding.opening}
        </p>
      </div>
    );
  } else if (gate.phase === "signin" || gate.phase === "setup") {
    // No account yet: Botloft asks for one first (spec 47.7).
    main = <AccountGate phase={gate.phase} cloud={gate.cloud} onDone={gate.done} />;
  } else if (gate.phase === null) {
    // Whether the account is here is not known yet.
    main = null;
  } else if (!hasCrews && !makerOpen && page !== "assistants") {
    // The sidebar stays, with the account area, before the first crew too.
    main = (
      <div className="flex min-h-0 flex-1">
        <Rail />
        {/* Settings takes the whole window, without the list (spec 15.1). */}
        {page !== "settings" && <Sidebar />}
        {page === "settings" ? (
          <main className="flex min-w-0 flex-1 flex-col bg-panel">
            <SettingsPage />
          </main>
        ) : (
          <Welcome />
        )}
      </div>
    );
  } else {
    main = (
      <div className="flex min-h-0 flex-1">
        <Rail />
        <SidebarSlot away={page === "settings"}>
          <Sidebar />
        </SidebarSlot>
        <main className="flex min-w-0 flex-1 flex-col bg-panel">
          {runtimeError ? (
            <div className="border-line border-b p-3">
              <Callout tone="danger" title={t.shell.botsCantStart}>
                <ClaudeCodeHelp error={runtimeError} />
              </Callout>
            </div>
          ) : (
            needsClaude && <ClaudeSignInNotice signedOut={signedOut} />
          )}
          <AwayNotice />
          <Selection />
        </main>
      </div>
    );
  }

  // What waits for the owner is read once here, for the home and the rail.
  return (
    <PendingProvider>
      <div className="flex h-full flex-col">
        <TitleBar
          status={
            <>
              <UpdateButton />
              <FailedDeliveries />
              <ConnectionStatus />
            </>
          }
        >
          {hasCrews && <SidebarToggle />}
          {hasCrews && <Breadcrumb />}
        </TitleBar>
        {main}
      </div>
    </PendingProvider>
  );
}

/** What the main pane shows; another bot, crew or page rises in. */
function Selection() {
  const page = useApp((state) => state.page);
  const crew = useApp((state) => (state.selectedCrewId ? state.crews[state.selectedCrewId] : null));
  const bot = useApp((state) => (state.selectedBotId ? state.bots[state.selectedBotId] : null));
  let view: ReactNode;
  if (page === "search") {
    view = <SearchPage />;
  } else if (page === "routines") {
    view = <RoutinesPage />;
  } else if (page === "links") {
    view = <LinksPage />;
  } else if (page === "settings") {
    view = <SettingsPage />;
  } else if (page === "assistants") {
    view = <AssistantsView />;
  } else if (crew && bot) {
    view = <BotView bot={bot} crew={crew} />;
  } else if (isSolo(crew)) {
    // An assistant's crew is no page of its own (spec 46.2).
    view = <AssistantsView />;
  } else if (crew) {
    view = <CrewView crew={crew} />;
  } else {
    view = <HomeView />;
  }
  const key = page ?? bot?.id ?? crew?.id ?? "home";
  // From one agent to another, the most frequent move: a short fade only.
  // Decided once per move, so a later render of the same pane keeps it.
  const last = useRef({ key, motion: "pane-rise" });
  if (last.current.key !== key) {
    const fromAgent = last.current.key.startsWith("bot_") && key.startsWith("bot_");
    last.current = { key, motion: fromAgent ? "pane-fade" : "pane-rise" };
  }
  return (
    <div key={key} className={`${last.current.motion} flex min-h-0 flex-1 flex-col`}>
      {view}
    </div>
  );
}

function Breadcrumb() {
  const crew = useApp((state) => (state.selectedCrewId ? state.crews[state.selectedCrewId] : null));
  const bot = useApp((state) => (state.selectedBotId ? state.bots[state.selectedBotId] : null));
  const selectCrew = useApp((state) => state.selectCrew);
  const openPage = useApp((state) => state.openPage);
  const page = useApp((state) => state.page);
  const t = useT();
  // A rail page or the home says its name in big letters already: no crumb
  // repeats it. The crumb is for where an agent sits, crew > agent.
  if (page || !crew) {
    return null;
  }
  return (
    <>
      {/* An assistant sits in the assistants, not in its hidden crew (spec 46.5). */}
      {isSolo(crew) && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <button
            type="button"
            onClick={() => openPage("assistants")}
            className="flex min-w-0 items-center gap-1.5 text-ink-soft hover:text-ink"
          >
            <AssistantsMark size={16} />
            <span className="truncate">{t.assistants.title}</span>
          </button>
        </>
      )}
      {/* The Maker's crew is no place of the owner's (spec 36.2). */}
      {!crew.system && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <button
            type="button"
            onClick={() => selectCrew(crew.id)}
            className="flex min-w-0 items-center gap-1.5 text-ink-soft hover:text-ink"
          >
            <CrewMark crew={crew} size={16} />
            <span className="truncate">{crew.name}</span>
          </button>
        </>
      )}
      {bot && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <BotAvatar color={bot.color} botId={bot.id} size={14} />
          <span className="truncate font-medium">{bot.name}</span>
        </>
      )}
    </>
  );
}

/** Shown only when the connection is not healthy. */
function ConnectionStatus() {
  const t = useT();
  const connection = useApp((state) => state.connection);
  if (connection.kind === "open") {
    return null;
  }
  const lost = connection.kind === "failed" || connection.kind === "closed";
  const Icon = lost ? TriangleAlert : LoaderCircle;
  return (
    <span
      role="status"
      className={`mr-1 flex items-center gap-1.5 px-2 font-medium text-xs ${lost ? "text-danger" : "text-warn"}`}
    >
      <Icon aria-hidden size={13} className={lost ? "" : "animate-spin"} />
      {lost ? t.shell.connection.lost : t.shell.connection.reconnecting}
    </span>
  );
}

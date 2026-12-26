// The connected app: title bar, crews on the left, the selection on the
// right.

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { DevBreak } from "../dev/DevBreak";
import { AccountGate } from "../features/account/gate/AccountGate";
import { useAccountGate } from "../features/account/gate/useAccountGate";
import { SettingsPage } from "../features/account/SettingsPage";
import { useSettingsKey } from "../features/account/settingsKey";
import { AssistantsView } from "../features/assistants/AssistantsView";
import { BotView } from "../features/bots/BotView";
import { AgencyPage } from "../features/catalog/AgencyPage";
import { CrewView } from "../features/crews/CrewView";
import { Sidebar } from "../features/crews/Sidebar";
import { AwayNotice } from "../features/desktop/AwayNotice";
import { useLocaleToDaemon } from "../features/desktop/useLocaleToDaemon";
import { EngineSetup } from "../features/engines/EngineSetup";
import { needsHelp } from "../features/engines/engineFacts";
import { agentsOn, useEngineCheck } from "../features/engines/useEngineCheck";
import { HomeView } from "../features/home/HomeView";
import { PendingProvider } from "../features/home/pending";
import { LibraryPage } from "../features/library/LibraryPage";
import { LinksPage } from "../features/links/LinksPage";
import { FailedDeliveries } from "../features/messages/FailedDeliveries";
import { ModelNews } from "../features/models/ModelNews";
import { Welcome } from "../features/onboarding/Welcome";
import { RoutinesPage } from "../features/routines/RoutinesPage";
import { SearchPage } from "../features/search/SearchPage";
import { useSearchKey } from "../features/search/searchKey";
import { ToolsPlace } from "../features/tools/ToolsPlace";
import { UpdateButton } from "../features/updates/UpdateButton";
import { WhatsNew } from "../features/whatsNew/WhatsNew";
import { useT } from "../i18n";
import { crewList, makerBot, type Page } from "../store/app";
import { assistantList, isSolo } from "../store/assistants";
import { useApp } from "../store/context";
import { Callout } from "../ui/Callout";
import { Details } from "../ui/Details";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { LoadError } from "../ui/LoadError";
import { useBotAlerts } from "./alerts";
import { useAttentionMark } from "./attention";
import { ClaudeSignInNotice } from "./ClaudeSignInNotice";
import { useFolderNotices } from "./folders";
import { MissedNotice } from "./MissedNotice";
import { Rail } from "./Rail";
import { useRoutineAlerts } from "./routineAlerts";
import { areaFallback, screenFallback } from "./ScreenCrashed";
import { SidebarSlot, SidebarToggle } from "./sidebarToggle";
import { useOpenAtSignIn } from "./signIn";
import { useAppSounds } from "./sounds";
import { TitleBar } from "./TitleBar";
import { Breadcrumb, Piece } from "./TitleBarParts";
import { useTray } from "./tray";

export function Workspace() {
  const t = useT();
  useLocaleToDaemon();
  const loaded = useApp((state) => state.loaded);
  const loadError = useApp((state) => state.loadError);
  const reload = useApp((state) => state.reload);
  // An assistant is a place of the owner's too (spec 46.5).
  const hasCrews = useApp((state) => crewList(state).length > 0 || assistantList(state).length > 0);
  // Before the first crew, the Maker's chat opens in place of the welcome.
  const makerOpen = useApp(
    (state) => state.selectedBotId !== null && makerBot(state)?.id === state.selectedBotId,
  );
  const page = useApp((state) => state.page);
  // Claude Code missing or signed out only matters to agents that run on it.
  // Another engine's trouble shows in the chats of its own agents.
  const needsClaude = useApp((state) => agentsOn(state, "claude").length > 0);
  const claude = useEngineCheck("claude");
  const signedOut = needsClaude && claude.stage === "signedOut";
  const claudeStuck = needsClaude && !signedOut && needsHelp(claude.stage);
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
        <LoadError title={t.shell.loadFailed} error={loadError} onRetry={reload} />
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
    main =
      gate.cloud.error === null ? null : (
        <div className="p-6">
          <LoadError
            title={t.account.cloud.loadFailed}
            error={gate.cloud.error}
            onRetry={gate.cloud.refresh}
          />
        </div>
      );
  } else if (!hasCrews && !makerOpen && page !== "assistants") {
    // The sidebar stays, with the account area, before the first crew too.
    main = (
      <div className="flex min-h-0 flex-1">
        <Rail />
        {/* Settings takes the whole window, without the list (spec 15.1). */}
        {page !== "settings" && <Sidebar />}
        {page !== null && BEFORE_A_CREW.has(page) ? (
          <main className="flex min-w-0 flex-1 flex-col bg-panel">
            <Selection />
          </main>
        ) : (
          <Welcome />
        )}
        <WhatsNew fresh />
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
          {claudeStuck ? (
            <div className="border-line border-b p-3">
              <Callout tone="danger" title={t.shell.botsCantStart}>
                {t.engines.stuck(t.bots.dialog.agent.engine.claude)}
                <EngineSetup engine="claude" check={claude.check} stage={claude.stage} />
                {claude.check?.error && <Details>{claude.check.error}</Details>}
              </Callout>
            </div>
          ) : (
            needsClaude && <ClaudeSignInNotice signedOut={signedOut} />
          )}
          <MissedNotice />
          <AwayNotice />
          <ModelNews />
          <Selection />
        </main>
        <WhatsNew />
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
              <Piece>
                <UpdateButton />
              </Piece>
              <Piece>
                <FailedDeliveries />
              </Piece>
              <Piece>
                <ConnectionStatus />
              </Piece>
            </>
          }
        >
          {hasCrews && (
            <Piece>
              <SidebarToggle />
            </Piece>
          )}
          {hasCrews && (
            <Piece>
              <Breadcrumb />
            </Piece>
          )}
        </TitleBar>
        {/* What breaks below the bar leaves the bar, the store and the tray (spec 15.3). */}
        <ErrorBoundary layer="area" fallback={areaFallback}>
          {import.meta.env.DEV && <DevBreak layer="area" />}
          {main}
        </ErrorBoundary>
      </div>
    </PendingProvider>
  );
}

/**
 * The places that open before the first crew too: Ctrl+K goes to Settings
 * from the search (spec 8.8), and the agency makes the first agent.
 */
const BEFORE_A_CREW = new Set<Page>(["settings", "search", "library", "agency", "tools"]);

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
  } else if (page === "library") {
    view = <LibraryPage />;
  } else if (page === "agency") {
    view = <AgencyPage />;
  } else if (page === "tools") {
    view = <ToolsPlace />;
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
      {/* The rail and the list stay; another place starts it over. */}
      <ErrorBoundary layer="screen" fallback={screenFallback}>
        {import.meta.env.DEV && <DevBreak layer="screen" />}
        {view}
      </ErrorBoundary>
    </div>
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

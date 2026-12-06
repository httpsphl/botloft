import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot, BotFile, Crew } from "../../lib/protocol.gen";
import { useWindowVisible } from "../../shell/visibility";
import { routinesOf } from "../../store/app";
import { useApp } from "../../store/context";
import { openConversationOf } from "../../store/conversations";
import { seenKey } from "../../store/seen";
import { PanelClosing, PanelRestored } from "../../ui/panelMotion";
import { type Tab, Tabs, tabId } from "../../ui/Tabs";
import { useStable } from "../../ui/useStable";
import { useIsMain } from "../assistants/useMain";
import { BrowserPanel } from "../browser/BrowserPanel";
import { ShowBrowser } from "../browser/showBrowser";
import { ChatView } from "../chat/ChatView";
import { TurnFiles } from "../chat/turnFiles";
import { DesktopPanel } from "../desktop/DesktopPanel";
import { ShowDesktop } from "../desktop/showDesktop";
import { DocumentPanel } from "../documents/DocumentPanel";
import { ShowDocument } from "../documents/showDocument";
import { useDocumentSide } from "../documents/useOpenDocument";
import { FilesPanel } from "../files/FilesPanel";
import { ShowFile } from "../files/showFile";
import { useBotFiles } from "../files/useBotFiles";
import { IdeasPane } from "../ideas/IdeasPane";
import { OverviewPanel } from "../overview/OverviewPanel";
import { BotRoutines } from "../routines/RoutineList";
import { ScreensPanel } from "../screens/ScreensPanel";
import { ShowScreen } from "../screens/showScreen";
import { useScreens } from "../screens/useScreens";
import { Dock } from "../terminal/ComputerDock";
import { ShowTerminal } from "../terminal/showTerminal";
import { TerminalPanel } from "../terminal/TerminalPanel";
import { Details } from "./BotDetails";
import { BotHeader } from "./BotHeader";
import { Notices } from "./BotPanels";
import { stateView } from "./BotStateBadge";
import { useFollowBot } from "./useFollowBot";
import { usePanel } from "./usePanel";

/** Ideas only on the main assistant's page (spec 49.3). */
type Pane = "chat" | "routines" | "ideas";

/**
 * A bot's conversation and its routines, with its details in a side panel
 * (spec 15.1, 20.9).
 */
export function BotView({ bot, crew }: { bot: Bot; crew: Crew }) {
  const t = useT();
  // Kept per bot in the store: the panel the owner left open is back when
  // they come back to the bot, and one they closed stays closed (spec 15.1).
  const { side, setSide, beside, restored, closing } = usePanel(bot.id);
  const [chosen, setPane] = useState<Pane>("chat");
  const main = useIsMain(bot.id);
  const pane = chosen === "ideas" && !main ? "chat" : chosen;
  const files = useBotFiles(bot, side === "files");
  // What the owner has seen: files newer than this are new to them.
  const [seenAt, setSeenAt] = useState(() => Date.now());
  const [since, setSince] = useState(seenAt);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new bot has its own files to see
  useEffect(() => {
    const now = Date.now();
    setSeenAt(now);
    setSince(now);
  }, [bot.id]);
  const [shown, setShown] = useState<string | null>(null);
  // A file shared in the chat, for when the panel's list leaves it out.
  const [described, setDescribed] = useState<BotFile | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another bot's file is not this bot's
  useEffect(() => setShown(null), [bot.id]);
  const filesOpen = side === "files";
  const seen = () => {
    // What was there when the panel opened or closed counts as seen.
    setSince(seenAt);
    setSeenAt(Date.now());
  };
  const toggleFiles = () => {
    seen();
    setShown(null);
    setSide(filesOpen ? null : "files");
  };
  // A tool line in the chat points to its file: read the list first, so the
  // file is in it when the panel goes to it.
  // Stable, so the chat does not re-render when this view does.
  const showFile = useStable(async (path: string, file?: BotFile) => {
    if (!filesOpen) {
      seen();
    }
    setSide("files");
    await files.refresh();
    setDescribed(file ?? null);
    setShown(path);
  });
  const fresh = filesOpen ? 0 : files.files.filter((file) => file.modifiedAt > seenAt).length;
  // What each turn made without sharing it shows under the turn (spec 15.1).
  const openFiles = useStable(() => {
    if (!filesOpen) {
      seen();
    }
    setShown(null);
    setSide("files");
  });
  const turnFiles = useMemo(
    () => ({ files: files.files, open: openFiles }),
    [files.files, openFiles],
  );
  const routines = useApp(useShallow((state) => routinesOf(state, bot.id)));
  // While the owner can see the chat, each new reply of the open
  // conversation is seen (spec 15.1, 40.7).
  const visible = useWindowVisible();
  const openId = useApp((state) => openConversationOf(state, bot.id));
  const replyAt = useApp((state) => state.replyAt[seenKey(bot.id, openId)]);
  const markSeenIn = useApp((state) => state.markSeenIn);
  useEffect(() => {
    if (visible && replyAt !== undefined) {
      markSeenIn(bot.id, openId);
    }
  }, [bot.id, openId, visible, replyAt, markSeenIn]);
  // A browser at rest is open, but the bot is not using it (spec 21.2).
  const browsing = useApp((state) => {
    const browser = state.browsers[bot.id];
    return browser?.status === "starting" || (browser?.status === "open" && !browser.resting);
  });
  const browserOpen = side === "browser";
  const asking = useApp((state) => Boolean(state.browsers[bot.id]?.ask));
  // Each ask to open the browser in the owner's hands counts up (spec 21.10).
  const [takeBrowser, setTakeBrowser] = useState(0);
  const screens = useScreens(bot);
  const screensOpen = side === "screens";
  const [screenPath, setScreenPath] = useState<string | null>(null);
  const showScreen = useStable((path: string | null) => {
    if (filesOpen) {
      seen();
    }
    setSide("screens");
    setScreenPath(path);
    void screens.refresh();
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: another bot's screen is not this bot's
  useEffect(() => setScreenPath(null), [bot.id]);
  const showBrowser = useStable((options?: { take?: boolean }) => {
    if (filesOpen) {
      seen();
    }
    setSide("browser");
    if (options?.take) {
      setTakeBrowser((count) => count + 1);
    }
  });
  const showTerminal = useStable(() => {
    if (filesOpen) {
      seen();
    }
    setSide("terminal");
  });
  const showDesktop = useStable(() => {
    if (filesOpen) {
      seen();
    }
    setSide("desktop");
  });
  // A document's card in the chat opens it to read (spec 48.5).
  const doc = useDocumentSide(bot.id, side, setSide, () => filesOpen && seen());
  // The panel follows what the bot starts doing (spec 15.1), over the one
  // that came back too.
  useFollowBot({
    bot,
    side,
    writing: screens.writing,
    open: (panel) => {
      if (panel === "browser") {
        showBrowser();
      } else if (panel === "desktop") {
        showDesktop();
      } else {
        showScreen(null);
      }
    },
    close: (panel) => side === panel && setSide(null),
  });
  // The dock of the bot's computer: browser, terminal and files.
  const dock = {
    open: side,
    pick: (place: "browser" | "terminal" | "files" | "desktop") => {
      if (place === "browser") {
        showBrowser();
      } else if (place === "terminal") {
        showTerminal();
      } else if (place === "desktop") {
        showDesktop();
      } else if (!filesOpen) {
        toggleFiles();
      }
    },
  };
  const view = stateView(bot, crew.paused, t);
  const tabs: Tab<Pane>[] = [
    { id: "chat", label: t.routines.chatTab },
    {
      id: "routines",
      label: routines.length > 0 ? `${t.routines.tab} (${routines.length})` : t.routines.tab,
    },
    ...(main ? [{ id: "ideas" as const, label: t.ideas.tab }] : []),
  ];

  return (
    <section aria-label={bot.name} className="flex min-h-0 flex-1 flex-col">
      <BotHeader
        bot={bot}
        crew={crew}
        overviewOpen={side === "overview"}
        onToggleOverview={() => setSide(side === "overview" ? null : "overview")}
        detailsOpen={side === "details"}
        onToggleDetails={() => setSide(side === "details" ? null : "details")}
        filesOpen={filesOpen}
        freshFiles={fresh}
        onToggleFiles={toggleFiles}
        browserOpen={browserOpen}
        browsing={browsing}
        asking={asking}
        onToggleBrowser={() => (browserOpen ? setSide(null) : showBrowser())}
        screensOpen={screensOpen}
        drawing={screens.writing !== null}
        onToggleScreens={() => (screensOpen ? setSide(null) : showScreen(null))}
        documentsOpen={side === "document"}
        onToggleDocuments={doc.toggle}
      />
      <Notices bot={bot} crew={crew} view={view} />
      <Tabs<Pane> label={bot.name} tabs={tabs} value={pane} onChange={setPane} />
      {/* A panel slides out over the chat, and is cut at the window's edge. */}
      <div className="relative flex min-h-0 flex-1 overflow-x-clip">
        <div
          key={pane}
          role="tabpanel"
          aria-labelledby={tabId(pane)}
          className="tab-in flex min-h-0 min-w-0 flex-1"
        >
          {pane === "chat" ? (
            <ShowFile.Provider value={showFile}>
              <ShowBrowser.Provider value={showBrowser}>
                <ShowScreen.Provider value={showScreen}>
                  <ShowTerminal.Provider value={showTerminal}>
                    <ShowDesktop.Provider value={showDesktop}>
                      <ShowDocument.Provider value={doc.open}>
                        <TurnFiles.Provider value={turnFiles}>
                          <ChatView bot={bot} stopped={bot.paused || crew.paused} />
                        </TurnFiles.Provider>
                      </ShowDocument.Provider>
                    </ShowDesktop.Provider>
                  </ShowTerminal.Provider>
                </ShowScreen.Provider>
              </ShowBrowser.Provider>
            </ShowFile.Provider>
          ) : pane === "ideas" ? (
            <IdeasPane bot={bot} onSent={() => setPane("chat")} />
          ) : (
            <BotRoutines bot={bot} />
          )}
        </div>
        <Dock.Provider value={dock}>
          <PanelRestored.Provider value={restored}>
            <PanelClosing.Provider value={closing}>
              {beside === "overview" && <OverviewPanel bot={bot} onClose={() => setSide(null)} />}
              {beside === "details" && <Details bot={bot} onClose={() => setSide(null)} />}
              {beside === "browser" && (
                <BrowserPanel bot={bot} take={takeBrowser} onClose={() => setSide(null)} />
              )}
              {beside === "screens" && (
                <ScreensPanel
                  bot={bot}
                  data={screens}
                  path={screenPath}
                  onPath={setScreenPath}
                  onClose={() => setSide(null)}
                />
              )}
              {beside === "files" && (
                <FilesPanel
                  bot={bot}
                  data={files}
                  since={since}
                  path={shown}
                  described={described}
                  onPath={setShown}
                  onClose={toggleFiles}
                />
              )}
              {beside === "document" && (
                <DocumentPanel
                  bot={bot}
                  item={doc.item}
                  onOpen={doc.open}
                  onClose={() => setSide(null)}
                />
              )}
              {beside === "terminal" && <TerminalPanel bot={bot} onClose={() => setSide(null)} />}
              {beside === "desktop" && <DesktopPanel bot={bot} onClose={() => setSide(null)} />}
            </PanelClosing.Provider>
          </PanelRestored.Provider>
        </Dock.Provider>
      </div>
    </section>
  );
}

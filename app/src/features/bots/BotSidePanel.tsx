// The panel beside an agent's chat (spec 15.1), the one BotView keeps
// open; a panel that breaks leaves the chat beside it (spec 15.3).

import type { ComponentProps } from "react";
import type { Bot } from "../../lib/protocol.gen";
import { BrowserPanel } from "../browser/BrowserPanel";
import { DesktopPanel } from "../desktop/DesktopPanel";
import { DocumentPanel } from "../documents/DocumentPanel";
import { FilesPanel } from "../files/FilesPanel";
import { OverviewPanel } from "../overview/OverviewPanel";
import { ScreensPanel } from "../screens/ScreensPanel";
import { TerminalPanel } from "../terminal/TerminalPanel";
import { Details } from "./BotDetails";
import { PanelGuard } from "./PanelGuard";
import type { Side } from "./usePanel";

interface Props {
  bot: Bot;
  /** The panel on screen, or the one sliding out. */
  beside: Side;
  /** The owner closed it. */
  closed: boolean;
  onClose(): void;
  /** Tells the panels the one leaving is gone (usePanel). */
  onGone: (() => void) | undefined;
  /** Counts up on each ask to open the browser in the owner's hands. */
  take: number;
  screens: Omit<ComponentProps<typeof ScreensPanel>, "bot" | "onClose">;
  files: Omit<ComponentProps<typeof FilesPanel>, "bot">;
  doc: Pick<ComponentProps<typeof DocumentPanel>, "item" | "onOpen">;
}

export function BotSidePanel({
  bot,
  beside,
  closed,
  onClose,
  onGone,
  take,
  screens,
  files,
  doc,
}: Props) {
  return (
    <PanelGuard shown={beside} closed={closed} onClose={onClose} onGone={onGone}>
      {beside === "overview" && <OverviewPanel bot={bot} onClose={onClose} />}
      {beside === "details" && <Details bot={bot} onClose={onClose} />}
      {beside === "browser" && <BrowserPanel bot={bot} take={take} onClose={onClose} />}
      {beside === "screens" && <ScreensPanel bot={bot} {...screens} onClose={onClose} />}
      {beside === "files" && <FilesPanel bot={bot} {...files} />}
      {beside === "document" && <DocumentPanel bot={bot} {...doc} onClose={onClose} />}
      {beside === "terminal" && <TerminalPanel bot={bot} onClose={onClose} />}
      {beside === "desktop" && <DesktopPanel bot={bot} onClose={onClose} />}
    </PanelGuard>
  );
}

// The panels beside an agent's chat, in the order the header lists them
// (spec 15.1): about the agent, what it made, then its computer, with the
// icons the dock of that computer uses.

import {
  BookOpenText,
  Folder,
  Globe,
  Info,
  LayoutTemplate,
  type LucideIcon,
  Monitor,
  SquareTerminal,
} from "lucide-react";
import type { Messages } from "../../i18n";
import type { BotPanel } from "../../store/app";
import { OverviewIcon } from "../overview/icon";

/** Each panel's icon, in the order of the list. A panel missing here does not compile. */
export const PANEL_ICONS: Record<BotPanel, LucideIcon> = {
  overview: OverviewIcon,
  details: Info,
  files: Folder,
  document: BookOpenText,
  screens: LayoutTemplate,
  browser: Globe,
  terminal: SquareTerminal,
  desktop: Monitor,
};

export const PANEL_ORDER = Object.keys(PANEL_ICONS) as BotPanel[];

/** Each panel by the name at its own top, so the list and the panel agree. */
export function panelNames(t: Messages): Record<BotPanel, string> {
  return {
    overview: t.overview.heading,
    details: t.bots.details.heading,
    files: t.files.heading,
    document: t.documents.heading,
    screens: t.screens.heading,
    browser: t.browser.heading,
    terminal: t.terminal.heading,
    desktop: t.desktop.panel.heading,
  };
}

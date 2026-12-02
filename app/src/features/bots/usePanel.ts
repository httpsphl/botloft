// The panel beside a bot's chat (spec 15.1): which one is open, kept per
// bot in the store so it comes back with the bot, and the one sliding
// closed while it leaves. A bot the owner has not touched the panels of
// opens with its overview (spec 33.2), when the chat keeps room to read
// beside it.

import { useEffect, useMemo, useState } from "react";
import type { BotPanel } from "../../store/app";
import { useApp } from "../../store/context";
import { storedWidth } from "../../ui/SidePanel";

export type Side = BotPanel | null;

/** The panel beside a bot nobody chose one for yet. */
export const FIRST_PANEL: BotPanel = "overview";
/** The chat keeps at least this much (CSS px) beside the first panel. */
export const CHAT_ROOM = 600;
/** The overview's width until the owner drags it (OverviewPanel). */
export const OVERVIEW_WIDTH = 360;
/** The rail and the list at their usual width, where nothing is laid out. */
const BESIDE_MAIN = 56 + 288;

/**
 * Whether the overview can open by itself: the main area as it is, less
 * the overview's width, still leaves the chat CHAT_ROOM.
 */
function roomForFirstPanel(): boolean {
  // Where nothing is laid out (tests), the window less the rail and the list.
  const main = document.querySelector("main")?.clientWidth || window.innerWidth - BESIDE_MAIN;
  return main - storedWidth("overview", OVERVIEW_WIDTH) >= CHAT_ROOM;
}

export function usePanel(botId: string) {
  // Looked at once each time the bot is opened.
  const [roomy] = useState(roomForFirstPanel);
  // Undefined: never chosen, so the overview. Null: the owner closed it.
  const side = useApp((state) => {
    const kept = state.panels[botId];
    return kept === undefined ? (roomy ? FIRST_PANEL : null) : kept;
  });
  const keepPanel = useApp((state) => state.setPanel);
  // The panel that came back is there at once; one opened after it slides.
  const [restored, setRestored] = useState(side !== null);
  const setSide = (panel: Side) => {
    setRestored(false);
    keepPanel(botId, panel);
  };
  // The panel on screen: the one open, or the last one while it slides
  // closed.
  const [leaving, setLeaving] = useState<Side>(null);
  useEffect(() => {
    if (side !== null) {
      setLeaving(side);
    }
  }, [side]);
  const closing = useMemo(
    () => (side === null && leaving !== null ? { closed: () => setLeaving(null) } : null),
    [side, leaving],
  );
  return { side, setSide, beside: side ?? leaving, restored, closing };
}

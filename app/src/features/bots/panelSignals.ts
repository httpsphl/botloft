// What an agent's panels have for the owner right now (spec 15.1), the
// most pressing first: the header says the first in words under the agent's
// name, and the list of panels notes each beside its panel. A panel that
// is open says nothing: the owner is looking at it.

import type { BotPanel } from "../../store/app";

export interface PanelSignals {
  /** The agent asked the owner for a hand in its browser (spec 21.10). */
  asking: boolean;
  /** The agent's browser is open and in use (spec 21.8). */
  browsing: boolean;
  /** The agent is writing a screen (spec 22.5). */
  drawing: boolean;
  /** Files that showed up since the owner last looked. */
  freshFiles: number;
}

export type SignalKind = "help" | "drawing" | "browsing" | "files";

export interface PanelSignal {
  kind: SignalKind;
  /** The panel that shows it. */
  panel: BotPanel;
}

export function panelSignals(signals: PanelSignals, open: BotPanel | null): PanelSignal[] {
  const all: (PanelSignal | false)[] = [
    signals.asking && { kind: "help", panel: "browser" },
    signals.drawing && { kind: "drawing", panel: "screens" },
    // An ask already says the browser is in use.
    signals.browsing && !signals.asking && { kind: "browsing", panel: "browser" },
    signals.freshFiles > 0 && { kind: "files", panel: "files" },
  ];
  return all.filter((signal): signal is PanelSignal => signal !== false && signal.panel !== open);
}

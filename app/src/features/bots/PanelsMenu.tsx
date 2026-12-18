// The panels beside an agent's chat, behind one button of its header (spec
// 15.1): every place by its name, the open one marked (the button stands
// out and its hint names it), and a note beside the ones that have
// something for the owner.
// What is most pressing also shows in words under the agent's name.

import { PanelRight, X } from "lucide-react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import type { BotPanel } from "../../store/app";
import { CountBadge } from "../../ui/Badge";
import { FitLabel } from "../../ui/Button";
import { Menu, type MenuItem } from "../../ui/Menu";
import { TONES } from "../../ui/tone";
import { PANEL_ICONS, PANEL_ORDER, panelNames } from "./panelPlaces";
import { type PanelSignal, type PanelSignals, panelSignals } from "./panelSignals";

/** The panels of a bot's view, as its header sees them. */
export interface HeaderPanels extends PanelSignals {
  /** The panel open beside the chat. */
  open: BotPanel | null;
  /** Opens a panel; the one already open stays as it is. */
  pick(panel: BotPanel): void;
  close(): void;
}

/** A live signal's color: the ask stands out, a screen takes the agent's. */
function dotColor(signal: PanelSignal, bot: Bot): string {
  return signal.kind === "help"
    ? "var(--warn)"
    : signal.kind === "drawing"
      ? bot.color
      : "var(--work)";
}

export function PanelsMenu({ bot, panels }: { bot: Bot; panels: HeaderPanels }) {
  const t = useT();
  const words = t.bots.header;
  const names = panelNames(t);
  const signals = panelSignals(panels, panels.open);
  const [first] = signals;
  const items: MenuItem[] = PANEL_ORDER.map((panel) => {
    const signal = signals.find((each) => each.panel === panel);
    return {
      label: names[panel],
      icon: PANEL_ICONS[panel],
      checked: panels.open === panel,
      ...(signal && {
        note:
          signal.kind === "files"
            ? t.files.fresh(panels.freshFiles)
            : words.signal.note[signal.kind],
      }),
      onSelect: () => panels.pick(panel),
    };
  });
  if (panels.open) {
    items.push({ label: words.closePanel, icon: X, onSelect: panels.close });
  }
  return (
    <span data-panels className="relative">
      <Menu
        label={panels.open ? words.panelsOpen(names[panels.open]) : words.panels}
        icon={PanelRight}
        // The same word whatever is open: the buttons beside it never move.
        text={<FitLabel>{words.panels}</FitLabel>}
        quiet
        raised={panels.open !== null}
        items={items}
      />
      {first?.kind === "files" ? (
        // The notice under the name already says it in words.
        <span aria-hidden className="pointer-events-none absolute -top-1.5 -right-1.5">
          <CountBadge
            tone="work"
            count={panels.freshFiles}
            label={t.files.fresh(panels.freshFiles)}
          />
        </span>
      ) : (
        first && (
          <span
            aria-hidden
            className="live-dot pointer-events-none absolute top-0.5 right-0.5"
            style={{ background: dotColor(first, bot) }}
          />
        )
      )}
    </span>
  );
}

/**
 * The most pressing thing the panels have for the owner, in words, on the
 * line under the agent's name: one click opens its panel.
 */
export function PanelSignalChip({
  bot,
  signal,
  panels,
}: {
  bot: Bot;
  signal: PanelSignal;
  panels: HeaderPanels;
}) {
  const t = useT();
  const words = t.bots.header.signal;
  const Icon = PANEL_ICONS[signal.panel];
  const said = {
    help: { text: words.help, hint: t.browser.help.needs(bot.name) },
    drawing: { text: words.drawing, hint: t.screens.drawing(bot.name) },
    browsing: { text: words.browsing, hint: t.browser.browsing(bot.name) },
    // The count already says it all.
    files: { text: t.files.fresh(panels.freshFiles), hint: undefined },
  }[signal.kind];
  return (
    <button
      type="button"
      title={said.hint}
      onClick={(event) => {
        // The notice leaves with its panel open: the focus goes to the
        // button that now names that panel, not to nowhere.
        const button = event.currentTarget
          .closest("header")
          ?.querySelector<HTMLElement>("[data-panels] button");
        panels.pick(signal.panel);
        button?.focus();
      }}
      // Drawn over its line's edges, so the header keeps its height when it
      // shows; the room under it takes the click too (the name is above).
      className={`relative -my-0.5 inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-medium text-xs transition-colors before:absolute before:inset-x-0 before:top-0 before:-bottom-1.5 ${
        signal.kind === "help"
          ? `${TONES.warn.soft} hover:bg-warn/25`
          : `${TONES.work.soft} hover:bg-work/25`
      }`}
    >
      <Icon aria-hidden size={12} className="shrink-0" />
      <span className="truncate">{said.text}</span>
    </button>
  );
}

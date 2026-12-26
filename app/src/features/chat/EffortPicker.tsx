// How much the agent thinks before it answers (spec 7.4), on a slider below
// the chat as in Claude's apps, with the levels its model takes.

import { ChevronDown, Gauge } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { Level } from "../../lib/engineModels";
import type { Bot } from "../../lib/protocol.gen";
import { usePresence } from "../../ui/presence";
import { revealAbove } from "../../ui/reveal";
import { POPOVER } from "../../ui/surface";
import { useDismiss } from "../../ui/useDismiss";
import { EffortSlider } from "./EffortSlider";
import { useEffortChoice } from "./useEffortChoice";

/** How long the slider rests on a stop before the bot is told. */
const SETTLE_MS = 400;

/**
 * Where the menu opens: "end" over the chat's row, from its right edge, where
 * the picker sits; "start" over the nearest positioned box around the
 * picker, from its left edge, for a picker that sits on that box's left.
 */
export type OpensFrom = "end" | "start";

export function EffortPicker({
  bot,
  onLater,
  opensFrom = "end",
}: {
  bot: Bot;
  onLater(text: string): void;
  opensFrom?: OpensFrom;
}) {
  const m = useT().chat.effort;
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  /** Where the owner left the slider, until the bot has it. */
  const [draft, setDraft] = useState<Level | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const choice = useEffortChoice(bot, onLater);
  const { recommended, unavailable } = choice;
  const shown = draft ?? choice.chosen;
  const label = unavailable ? m.unavailable : shown ? m.names[shown] : m.recommended;

  // The recommended stop follows the model: it is the bot's default.
  const commit = async (level: Level) => {
    await choice.set(level === recommended ? "default" : level, m.names[level]);
    setDraft(null);
  };
  const latest = useRef(commit);
  latest.current = commit;
  const pending = useRef<Level | null>(null);

  const flush = useCallback(() => {
    clearTimeout(settle.current);
    const level = pending.current;
    pending.current = null;
    if (level) {
      void latest.current(level);
    }
  }, []);
  // A stop the owner left the slider on is not lost with the menu.
  useEffect(() => flush, [flush]);

  const close = useCallback(() => {
    flush();
    setOpen(false);
  }, [flush]);
  useDismiss(open, root, close);
  // Away from the chat's row the menu can open inside a scrolling box.
  useEffect(() => {
    if (open && opensFrom === "start" && menu.current) {
      revealAbove(menu.current);
    }
  }, [open, opensFrom]);

  const slide = (level: Level) => {
    setDraft(level);
    pending.current = level;
    clearTimeout(settle.current);
    settle.current = setTimeout(flush, SETTLE_MS);
  };
  const reset = async () => {
    clearTimeout(settle.current);
    pending.current = null;
    await choice.set("default", recommended ? m.names[recommended] : m.recommended);
    setDraft(null);
  };

  if (!unavailable && choice.levels.length < 2) {
    return null;
  }
  const none = m.none(bot.name, choice.model ?? m.thisModel);
  return (
    <div ref={root} className="shrink-0">
      {pop.shown && (
        <div
          ref={menu}
          data-leaving={pop.leaving || undefined}
          inert={pop.leaving || undefined}
          role="dialog"
          aria-label={m.title}
          className={`absolute bottom-full mb-2 w-[22rem] max-w-[calc(100%-1.25rem)] ${
            opensFrom === "end" ? "right-2.5 origin-bottom-right" : "left-2.5 origin-bottom-left"
          } ${POPOVER} px-3.5 pt-3 pb-3`}
        >
          <p className="font-medium text-muted text-xs">{m.title}</p>
          {unavailable ? (
            <p className="mt-2 text-ink-soft text-sm">{none}</p>
          ) : (
            <EffortSlider choice={choice} shown={shown} who={bot.name} onSlide={slide} />
          )}
          <div className="mt-2.5 flex items-center gap-3 border-line border-t pt-2.5">
            <p className="min-w-0 flex-1 text-muted text-xs">{m.cost}</p>
            {choice.moved && !unavailable && (
              <button
                type="button"
                onClick={() => void reset()}
                className="shrink-0 rounded-lg px-1.5 py-0.5 font-medium text-ink-soft text-xs hover:bg-sunken hover:text-ink"
              >
                {m.useRecommended}
              </button>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={m.button(label)}
        title={unavailable ? none : shown ? m.hints[shown](bot.name) : m.unknown(bot.name)}
        onClick={() => (open ? close() : setOpen(true))}
        className={`flex h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 text-sm transition-colors hover:bg-sunken hover:text-ink ${
          open ? "bg-sunken text-ink" : unavailable ? "text-muted" : "text-ink-soft"
        }`}
      >
        <Gauge aria-hidden size={15} className="shrink-0" />
        <span className="hidden truncate @md:inline">{shown ? m.names[shown] : m.short}</span>
        <ChevronDown
          aria-hidden
          size={14}
          className={`hidden shrink-0 opacity-60 transition-transform duration-200 @md:block ${open ? "rotate-180" : ""}`}
        />
      </button>
    </div>
  );
}

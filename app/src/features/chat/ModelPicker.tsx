// Which model the agent runs on (spec 7.4, 30.5, 53.3), picked below the
// chat: the models of every engine that is on, each under its logo. One of
// another engine takes the agent there, with the end of the talk.

import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { AgentKind, Bot } from "../../lib/protocol.gen";
import { makerBot } from "../../store/app";
import { useApp } from "../../store/context";
import { usePresence } from "../../ui/presence";
import { revealAbove } from "../../ui/reveal";
import { POPOVER } from "../../ui/surface";
import { useDismiss } from "../../ui/useDismiss";
import { useEngines } from "../bots/useEngines";
import { EngineLogo } from "../engines/EngineLogo";
import { ClaudeModels } from "./ClaudeModels";
import type { OpensFrom } from "./EffortPicker";
import { EngineChange } from "./EngineChange";
import { EngineModels } from "./EngineModels";
import { useChooseModel } from "./useChooseModel";
import { useModelLabel } from "./useModelLabel";

/** The agent's own engine first, then the others that are on. */
function useOffered(bot: Bot): AgentKind[] {
  const on = useEngines();
  // The Maker runs on Claude Code alone (spec 36.3).
  const stays = useApp((state) => makerBot(state)?.id === bot.id);
  return stays ? [bot.agent] : [bot.agent, ...on.filter((engine) => engine !== bot.agent)];
}

export function ModelPicker({
  bot,
  onLater,
  opensFrom = "end",
}: {
  bot: Bot;
  onLater(text: string): void;
  opensFrom?: OpensFrom;
}) {
  const t = useT();
  const m = t.chat.model;
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);
  // Away from the chat's row the menu can open inside a scrolling box.
  useEffect(() => {
    if (open && opensFrom === "start" && menu.current) {
      revealAbove(menu.current);
    }
  }, [open, opensFrom]);

  const engines = useOffered(bot);
  const label = useModelLabel(bot);
  const { choose, moving, asking, move, forget } = useChooseModel(bot, onLater);
  const working = bot.state === "busy" || bot.state === "needs_approval";
  const pick = (choice: Parameters<typeof choose>[0]) => {
    setOpen(false);
    void choose(choice);
  };

  return (
    // From the end, the menu sits over the picker itself, at its right edge.
    <div ref={root} className={opensFrom === "end" ? "relative min-w-0" : "min-w-0"}>
      {pop.shown && (
        <div
          ref={menu}
          data-leaving={pop.leaving || undefined}
          inert={pop.leaving || undefined}
          role="menu"
          aria-label={m.title}
          className={`absolute bottom-full mb-2 max-h-[min(70vh,34rem)] w-[22rem] overflow-y-auto ${
            opensFrom === "end"
              ? "right-0 max-w-[80vw] origin-bottom-right"
              : "left-2.5 max-w-[calc(100%-1.25rem)] origin-bottom-left"
          } ${POPOVER}`}
        >
          {engines.map((engine) => {
            const name = t.bots.dialog.agent.engine[engine];
            const waits = working && engine !== bot.agent;
            const props = { bot, open, waits, onPick: pick };
            return (
              // biome-ignore lint/a11y/useSemanticElements: a group of a menu, not of a form
              <div
                key={engine}
                role="group"
                aria-label={name}
                className="[&+&]:mt-1 [&+&]:border-line [&+&]:border-t"
              >
                <p className="sticky -top-1 z-10 flex items-center gap-2 bg-panel px-2.5 pt-2.5 pb-1.5 font-medium text-ink-soft text-xs">
                  <EngineLogo engine={engine} size={15} />
                  {name}
                </p>
                {waits && (
                  <p className="px-2.5 pb-1.5 text-muted text-xs">
                    {t.bots.dialog.agent.working(bot.name)}
                  </p>
                )}
                {engine === "claude" ? (
                  <ClaudeModels {...props} />
                ) : (
                  <EngineModels {...props} engine={engine} />
                )}
              </div>
            );
          })}
          <p className="mx-1 mt-1 border-line border-t px-1.5 pt-2 pb-1.5 text-muted text-xs">
            {m.cost}
          </p>
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={m.button(label)}
        aria-busy={moving || undefined}
        disabled={moving}
        title={t.chat.engines.runsOn(t.bots.dialog.agent.engine[bot.agent])}
        onClick={() => setOpen(!open)}
        className={`flex h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 text-sm text-ink-soft transition-colors hover:bg-sunken hover:text-ink disabled:opacity-60 ${
          open ? "bg-sunken text-ink" : ""
        }`}
      >
        <EngineLogo engine={bot.agent} size={14} />
        <span className="truncate">{moving ? t.chat.engines.moving : label}</span>
        <ChevronDown
          aria-hidden
          size={14}
          className={`hidden shrink-0 opacity-60 transition-transform duration-200 @xs:block ${open ? "rotate-180" : ""}`}
        />
      </button>
      {asking && <EngineChange bot={bot} pick={asking} onMove={move} onClose={forget} />}
    </div>
  );
}

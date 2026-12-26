// The model of a bot that does not run on Claude Code (spec 30), picked below
// the chat like Claude's. The agent lists its models; its effort is part of
// each name ("... (High)"), so there is no second picker.

import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { AgentModel, Bot } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { usePresence } from "../../ui/presence";
import { POPOVER } from "../../ui/surface";
import { attempt } from "../../ui/toast";
import { useDismiss } from "../../ui/useDismiss";
import { PickerOption } from "./PickerOption";

interface Props {
  bot: Bot;
  onLater(text: string): void;
  /** The side its menu opens from; the button's end by itself. */
  opensFrom?: "start" | "end";
}

export function AgentModelPicker({ bot, onLater, opensFrom = "end" }: Props) {
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const m = useT().chat.agentModel;
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  const [models, setModels] = useState<AgentModel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  // Asked each time the list is opened, which takes a few seconds when
  // Botloft reads it again; the one from before shows meanwhile.
  useEffect(() => {
    if (!open) {
      return;
    }
    let live = true;
    setFailed(false);
    api
      .call("agents.models", { agent: bot.agent })
      .then((list) => live && setModels(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, api, bot.agent]);

  const current = bot.agentModel;
  // On the engine's default it stays on the one it ran on (spec 53.8).
  const held = current === null ? (bot.modelVersion ?? null) : null;
  const running = current ?? held ?? bot.modelInUse;
  const nameOf = (id: string) => models?.find((model) => model.id === id)?.name ?? id;
  const label = running ? nameOf(running) : m.short;

  const choose = async (model: string | null) => {
    setOpen(false);
    // The default again takes it to what that is today.
    if (model === current && held === null) {
      return;
    }
    const working = bot.state === "busy" || bot.state === "needs_approval";
    await attempt(m.failed, async () => {
      putBot(await api.call("bots.setAgentModel", { botId: bot.id, model }));
      if (working) {
        onLater(m.later(bot.name, model === null ? m.short : nameOf(model)));
      }
    });
  };

  return (
    <div ref={root} className="relative min-w-0">
      {pop.shown && (
        <div
          data-leaving={pop.leaving || undefined}
          inert={pop.leaving || undefined}
          role="menu"
          aria-label={m.title}
          className={`absolute bottom-full mb-2 max-h-80 w-[22rem] max-w-[80vw] overflow-y-auto ${POPOVER} ${
            opensFrom === "start" ? "left-0 origin-bottom-left" : "right-0 origin-bottom-right"
          }`}
        >
          <p className="px-2.5 pt-1.5 pb-1 font-medium text-muted text-xs">{m.title}</p>
          <PickerOption
            name={m.short}
            hint={held ? m.defaultHeld(bot.name, nameOf(held)) : m.defaultHint(bot.name)}
            checked={current === null}
            onSelect={() => choose(null)}
          />
          {models === null && !failed && (
            <p className="px-2.5 py-2 text-muted text-xs">{m.loading}</p>
          )}
          {models === null && failed && (
            <p className="px-2.5 py-2 text-danger text-xs">{m.listFailed}</p>
          )}
          {models?.map((model) => (
            <PickerOption
              key={model.id}
              name={model.name}
              hint={model.id}
              checked={current === model.id}
              onSelect={() => choose(model.id)}
            />
          ))}
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={m.button(label)}
        onClick={() => setOpen(!open)}
        className={`flex h-8 max-w-full items-center gap-1 rounded-full px-2.5 text-sm text-ink-soft transition-colors hover:bg-sunken hover:text-ink ${
          open ? "bg-sunken text-ink" : ""
        }`}
      >
        <span className="truncate">{label}</span>
        <ChevronDown
          aria-hidden
          size={14}
          className={`hidden shrink-0 opacity-60 transition-transform duration-200 @xs:block ${open ? "rotate-180" : ""}`}
        />
      </button>
    </div>
  );
}

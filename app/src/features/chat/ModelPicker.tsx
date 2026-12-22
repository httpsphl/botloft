// Which Claude model the bot runs on (spec 7.4, 53.3), picked below the chat
// as in Claude's apps: what Claude Code lists for the account, the older
// versions folded. The button names the version the bot is on.

import { ChevronDown, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import {
  changesModel,
  choiceHint,
  chosenModel,
  type ModelChoice,
  modelLabel,
} from "../../lib/modelChoices";
import { modelName, runningVersion } from "../../lib/models";
import type { Bot } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { usePresence } from "../../ui/presence";
import { revealAbove } from "../../ui/reveal";
import { POPOVER, POPOVER_ITEM } from "../../ui/surface";
import { attempt } from "../../ui/toast";
import { useDismiss } from "../../ui/useDismiss";
import { useModelChoices } from "../models/useModelChoices";
import type { OpensFrom } from "./EffortPicker";
import { PickerOption } from "./PickerOption";

export function ModelPicker({
  bot,
  onLater,
  opensFrom = "end",
}: {
  bot: Bot;
  onLater(text: string): void;
  opensFrom?: OpensFrom;
}) {
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const m = useT().chat.model;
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

  const choices = useModelChoices(bot, open);
  const current = chosenModel(choices, bot);
  const chosen = choices.find((choice) => choice.value === current);
  // The version once it is known; until then, the choice.
  const version = runningVersion(bot);
  const label = version
    ? modelName(version)
    : bot.model === "default"
      ? m.short
      : modelLabel(bot.model, m);
  const older = choices.filter((choice) => choice.older);
  const [unfolded, setUnfolded] = useState(false);
  const showOlder = unfolded || chosen?.older === true;

  const choose = async (choice: ModelChoice) => {
    setOpen(false);
    if (!changesModel(choice, bot)) {
      return;
    }
    // The bot restarts on the new model once nothing is in progress.
    const working = bot.state === "busy" || bot.state === "needs_approval";
    await attempt(m.failed, async () => {
      putBot(await api.call("bots.setModel", { botId: bot.id, model: choice.value }));
      if (working) {
        onLater(m.later(bot.name, choice.name));
      }
    });
  };

  const option = (choice: ModelChoice) => (
    <PickerOption
      key={choice.value}
      name={choice.name}
      hint={choiceHint(choice, m, bot.name, bot)}
      checked={choice.value === current}
      onSelect={() => choose(choice)}
    />
  );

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
          <p className="px-2.5 pt-1.5 pb-1 font-medium text-muted text-xs">{m.title}</p>
          {choices.filter((choice) => !choice.older).map(option)}
          {older.length > 0 && !showOlder && (
            <button
              type="button"
              role="menuitem"
              aria-expanded={false}
              onClick={() => setUnfolded(true)}
              className={`py-2 text-ink-soft ${POPOVER_ITEM}`}
            >
              <ChevronRight aria-hidden size={14} className="shrink-0 opacity-60" />
              {m.older}
            </button>
          )}
          {older.length > 0 && showOlder && (
            <>
              <p className="px-2.5 pt-2 pb-1 font-medium text-muted text-xs">{m.older}</p>
              {older.map(option)}
            </>
          )}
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
        title={chosen && choiceHint(chosen, m, bot.name, bot)}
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

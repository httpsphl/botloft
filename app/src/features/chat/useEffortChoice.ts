// The effort an agent is at and the levels it can go to, the same thing on
// every engine (spec 7.4, 53.8): Claude Code takes them all; Codex says
// which each model takes; on Antigravity each level is a model of its own.

import { useT } from "../../i18n";
import {
  engineModels,
  idAt,
  LEVELS,
  type Level,
  listOf,
  modelOf,
  nearest,
  runningId,
} from "../../lib/engineModels";
import { modelName } from "../../lib/models";
import type { Bot, BotEffort, ModelEffort } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";

export interface EffortChoice {
  /** Weakest first; nothing to choose with fewer than two. */
  levels: readonly Level[];
  /** Where it is; `null` until the engine says which one its model uses. */
  chosen: Level | null;
  /** The one its model uses by itself, once known. */
  recommended: Level | null;
  /** Its model takes no effort at all. */
  unavailable: boolean;
  /** It was moved from what its model uses by itself. */
  moved: boolean;
  /** The model's name, when known. */
  model: string | null;
  set(effort: BotEffort, name: string): Promise<void>;
}

const isLevel = (value: ModelEffort | null): value is Level =>
  value !== null && (LEVELS as readonly string[]).includes(value);

export function useEffortChoice(bot: Bot, onLater: (text: string) => void): EffortChoice {
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const m = useT().chat.effort;
  const list = useApp((state) => listOf(state.models, bot.agent));
  const on = bot.agent === "claude" ? null : modelOf(engineModels(list ?? []), runningId(bot));

  const save = (name: string, call: () => Promise<Bot>) => {
    // The bot restarts on the new level once nothing is in progress.
    const working = bot.state === "busy" || bot.state === "needs_approval";
    return attempt(m.failed, async () => {
      putBot(await call());
      if (working) {
        onLater(m.later(bot.name, name));
      }
    });
  };

  if (bot.agent === "agy") {
    return {
      // Without the list there is no telling which levels there are.
      levels: on?.model.levels ?? [],
      chosen: on?.level ?? null,
      recommended: null,
      unavailable: false,
      moved: false,
      model: on?.model.name ?? null,
      set: async (effort, name) => {
        if (on && effort !== "default" && effort !== on.level) {
          const model = idAt(on.model, effort);
          await save(name, () => api.call("bots.setAgentModel", { botId: bot.id, model }));
        }
      },
    };
  }

  const levels = on && on.model.levels.length > 0 ? on.model.levels : LEVELS;
  const recommended = on?.model.own ?? (isLevel(bot.effortDefault) ? bot.effortDefault : null);
  return {
    levels,
    // One this model does not take runs at the nearest below (30.3.2).
    chosen: bot.effort === "default" ? recommended : nearest(levels, bot.effort),
    recommended,
    unavailable: bot.effortDefault === "none",
    moved: bot.effort !== "default",
    model: on?.model.name ?? (bot.modelInUse ? modelName(bot.modelInUse) : null),
    set: async (effort, name) => {
      if (effort !== bot.effort) {
        await save(name, () => api.call("bots.setEffort", { botId: bot.id, effort }));
      }
    },
  };
}

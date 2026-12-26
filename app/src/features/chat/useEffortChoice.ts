// The effort of an agent in the computer's chat (spec 7.4, 53.8), and how a
// new one reaches its engine.

import { useT } from "../../i18n";
import { type EffortState, effortOf } from "../../lib/effort";
import { listOf } from "../../lib/engineModels";
import type { Bot, BotEffort } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";

export interface EffortChoice extends EffortState {
  set(effort: BotEffort, name: string): Promise<void>;
}

export function useEffortChoice(bot: Bot, onLater: (text: string) => void): EffortChoice {
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const m = useT().chat.effort;
  const list = useApp((state) => listOf(state.models, bot.agent));
  const state = effortOf(bot, list);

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

  const set = async (effort: BotEffort, name: string) => {
    if (bot.agent !== "agy") {
      if (effort !== bot.effort) {
        await save(name, () => api.call("bots.setEffort", { botId: bot.id, effort }));
      }
      return;
    }
    const model = effort === "default" ? null : state.idFor(effort);
    if (model && effort !== state.chosen) {
      await save(name, () => api.call("bots.setAgentModel", { botId: bot.id, model }));
    }
  };
  return { ...state, set };
}

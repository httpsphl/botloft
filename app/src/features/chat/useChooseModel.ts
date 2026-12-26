// Picking a model in the chat (spec 7.4, 30.5): of the engine the agent is
// on, a change of model; of another one, the agent goes on there with it.

import { useState } from "react";
import { useT } from "../../i18n";
import type { AgentKind, Bot } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";
import { markTold, wasTold } from "../engines/toldMoves";

export interface Pick {
  engine: AgentKind;
  /** What `bots.setModel` takes on Claude Code, an id on the others; `null` is the engine's own. */
  model: string | null;
  /** How the owner reads it. */
  name: string;
  /** Not the one the agent is on already. */
  changes: boolean;
}

export function useChooseModel(bot: Bot, onLater: (text: string) => void) {
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const words = useT().chat;
  /** Waits for the owner to know what a change of engine means. */
  const [asking, setAsking] = useState<Pick | null>(null);
  const [moving, setMoving] = useState(false);

  const move = async ({ engine, model }: Pick) => {
    setMoving(true);
    try {
      const on = model === null ? {} : { model };
      putBot(await api.call("bots.setAgent", { botId: bot.id, agent: engine, ...on }));
      markTold(engine);
    } finally {
      setMoving(false);
    }
  };

  const choose = async (pick: Pick) => {
    if (!pick.changes) {
      return;
    }
    if (pick.engine !== bot.agent) {
      if (wasTold(pick.engine)) {
        await attempt(words.model.failed, () => move(pick));
      } else {
        setAsking(pick);
      }
      return;
    }
    // It restarts on the new model once nothing is in progress.
    const working = bot.state === "busy" || bot.state === "needs_approval";
    await attempt(words.model.failed, async () => {
      putBot(
        bot.agent === "claude"
          ? await api.call("bots.setModel", { botId: bot.id, model: pick.model ?? "default" })
          : await api.call("bots.setAgentModel", { botId: bot.id, model: pick.model }),
      );
      if (working) {
        onLater(words.model.later(bot.name, pick.name));
      }
    });
  };

  return { choose, moving, asking, move, forget: () => setAsking(null) };
}

// The name of the model an agent is on, for the button below the chat.

import { useT } from "../../i18n";
import { engineModels, listOf, modelOf, runningId } from "../../lib/engineModels";
import { modelLabel } from "../../lib/modelChoices";
import { modelName, runningVersion } from "../../lib/models";
import type { Bot } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

export function useModelLabel(bot: Bot): string {
  const m = useT().chat.model;
  const list = useApp((state) => listOf(state.models, bot.agent));
  if (bot.agent !== "claude") {
    const id = runningId(bot);
    return id ? (modelOf(engineModels(list ?? []), id)?.model.name ?? id) : m.short;
  }
  // The version once it is known; until then, the choice.
  const version = runningVersion(bot);
  if (version) {
    return modelName(version);
  }
  return bot.model === "default" ? m.short : modelLabel(bot.model, m);
}

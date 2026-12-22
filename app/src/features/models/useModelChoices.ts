// The models to choose from (spec 53.3), for the pickers and the cards.

import { useEffect, useMemo } from "react";
import { useT } from "../../i18n";
import { chosenModel, type ModelChoice, modelChoices, type On } from "../../lib/modelChoices";
import type { BotModel } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";

/**
 * The choices, with the one `on` is on. While `open`, the list is asked for
 * again: Botloft reads Claude Code's once more when the last reading is old,
 * and a new one comes by `models.changed`.
 */
export function useModelChoices(on?: On, open = true): ModelChoice[] {
  const api = useApi();
  const words = useT().chat.model;
  const list = useApp((state) => state.models?.models);
  const putModels = useApp((state) => state.putModels);
  useEffect(() => {
    if (open) {
      // Without an answer the last list stays.
      api.call("models.list").then(putModels, () => {});
    }
  }, [api, open, putModels]);
  return useMemo(() => modelChoices(list, words, on), [list, words, on]);
}

/** The choices for an agent someone suggested, and the one it was given. */
export function useSuggestedModel(
  asked: BotModel | undefined,
  open = true,
): { choices: ModelChoice[]; model: BotModel } {
  const on = useMemo(() => ({ model: asked ?? "default" }), [asked]);
  const choices = useModelChoices(on, open);
  return { choices, model: chosenModel(choices, on) };
}

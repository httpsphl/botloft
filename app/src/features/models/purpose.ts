// What a model of Antigravity or Codex is for, in the owner's words (spec
// 53.8): by its family, or what the engine itself says about it.

import type { Messages } from "../../i18n";
import { type EngineModel, familyOf } from "../../lib/engineModels";

export function purposeOf(t: Messages, bot: string, model: EngineModel): string {
  const family = familyOf(model);
  const { purposes, other } = t.chat.engines;
  const words = family && { ...t.chat.model.hints.families, ...purposes }[family];
  return words?.(bot) ?? model.description ?? other(bot, model.name);
}

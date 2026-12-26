// The effort an agent is at and the levels it can go to, the same thing on
// every engine (spec 7.4, 53.8): Claude Code takes them all; Codex says
// which each model takes; on Antigravity each level is a model of its own.
// The computer's slider and the phone's sheet read it from here.

import {
  engineModels,
  idAt,
  LEVELS,
  type Level,
  modelOf,
  nearest,
  type Running,
  runningId,
} from "./engineModels";
import { modelName } from "./models";
import type { AgentKind, AgentModel, BotEffort, ModelEffort } from "./protocol.gen";

export interface EffortState {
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
  /** The model that is `level`, where each level is one; `null` elsewhere. */
  idFor(level: Level): string | null;
}

export type Thinks = Running & {
  agent: AgentKind;
  effort: BotEffort;
  effortDefault?: ModelEffort | null;
};

const isLevel = (value: ModelEffort | null | undefined): value is Level =>
  value != null && (LEVELS as readonly string[]).includes(value);

/** `list` is what its engine listed; Claude Code needs none. */
export function effortOf(it: Thinks, list: readonly AgentModel[] | null): EffortState {
  const on = it.agent === "claude" ? null : modelOf(engineModels(list ?? []), runningId(it));
  if (it.agent === "agy") {
    return {
      // Without the list there is no telling which levels there are.
      levels: on?.model.levels ?? [],
      chosen: on?.level ?? null,
      recommended: null,
      unavailable: false,
      moved: false,
      model: on?.model.name ?? null,
      idFor: (level) => (on ? idAt(on.model, level) : null),
    };
  }
  const levels = on && on.model.levels.length > 0 ? on.model.levels : LEVELS;
  const recommended = on?.model.own ?? (isLevel(it.effortDefault) ? it.effortDefault : null);
  return {
    levels,
    // One this model does not take runs at the nearest below (30.3.2).
    chosen: it.effort === "default" ? recommended : nearest(levels, it.effort),
    recommended,
    unavailable: it.effortDefault === "none",
    moved: it.effort !== "default",
    model: on?.model.name ?? (it.modelInUse ? modelName(it.modelInUse) : null),
    idFor: () => null,
  };
}

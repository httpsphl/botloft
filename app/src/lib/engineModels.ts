// The models of Antigravity and Codex as the owner picks them (spec 53.8).
// Codex says which efforts each of its models takes. Antigravity lists every
// effort as a model of its own ("Gemini Neon (High)"), so those are read as
// one model with its efforts, and all engines are chosen from the same way.

import { isLater, modelLine } from "./modelLine";
import type { AgentKind, AgentModel, Bot, BotEffort, ClaudeModels } from "./protocol.gen";

export type OtherEngine = Exclude<AgentKind, "claude">;
export type Level = Exclude<BotEffort, "default">;

/** Weakest first. */
export const LEVELS: readonly Level[] = ["low", "medium", "high", "xhigh", "max"];

export interface EngineModel {
  name: string;
  /** What it takes, weakest first; empty when there is nothing to choose. */
  levels: Level[];
  /** The level it uses by itself, when the engine says. */
  own: Level | null;
  /** The id to ask for: one, or one for each level. */
  ids: { id: string; level: Level | null }[];
  /** What the engine says it is for, in its own words. */
  description: string | null;
  /** There is a later one of its family: shown folded, after the others. */
  older: boolean;
}

const NAMED: Record<string, Level> = {
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  "extra high": "xhigh",
  max: "max",
};

/** "Gemini Neon (High)" is "Gemini Neon" at "high". */
function split(name: string): { name: string; level: Level } | null {
  const [, base, inside] = /^(.*\S)\s*\(([^()]+)\)$/.exec(name) ?? [];
  const level = NAMED[inside?.toLowerCase() ?? ""];
  return base && level ? { name: base, level } : null;
}

const inOrder = (levels: Level[]) => LEVELS.filter((level) => levels.includes(level));

/** The models of a list, in its order. */
export function engineModels(list: readonly AgentModel[]): EngineModel[] {
  const models = together(list);
  const lines = models.map((model) => modelLine(familyId(model)));
  return models.map((model, index) => {
    const own = lines[index];
    const later = lines.some(
      (line) => own && line?.family === own.family && isLater(line.version, own.version),
    );
    return { ...model, older: later };
  });
}

/** The id without the level: "gemini-4-neon". */
function familyId({ ids }: EngineModel): string {
  const [first] = ids;
  return first?.level ? first.id.replace(/-[a-z]+$/, "") : (first?.id ?? "");
}

function together(list: readonly AgentModel[]): EngineModel[] {
  const sharing = new Map<string, number>();
  for (const model of list) {
    const base = split(model.name)?.name;
    if (base) {
      sharing.set(base, (sharing.get(base) ?? 0) + 1);
    }
  }
  const models: EngineModel[] = [];
  for (const { id, name, efforts, effort, description = null } of list) {
    const part = split(name);
    // The only one of its name: its effort is no choice, and stays in it.
    if (!part || (sharing.get(part.name) ?? 0) < 2) {
      const levels = inOrder((efforts ?? []).filter((level) => level !== "default"));
      const own = effort && effort !== "default" ? effort : null;
      const ids = [{ id, level: null }];
      models.push({ name, levels, own, ids, description, older: false });
      continue;
    }
    const same = models.find((model) => model.name === part.name);
    if (same) {
      same.ids.push({ id, level: part.level });
      same.levels = inOrder([...same.levels, part.level]);
    } else {
      const ids = [{ id, level: part.level }];
      const levels = [part.level];
      models.push({ name: part.name, levels, own: null, ids, description, older: false });
    }
  }
  return models;
}

/** The model of `id`, and the level that id means where each has its own. */
export function modelOf(
  models: readonly EngineModel[],
  id: string | null | undefined,
): { model: EngineModel; level: Level | null } | null {
  for (const model of models) {
    const found = model.ids.find((each) => each.id === id);
    if (found) {
      return { model, level: found.level };
    }
  }
  return null;
}

/** What the families are for, as their makers say; the first that fits. */
const FAMILIES = [
  // It pairs two of the others, so its id has their names too.
  "orchestrator",
  "carbon",
  "neon",
  "helium",
  "hydrogen",
  "astra",
  "sol",
  "terra",
  "luna",
  "fable",
  "opus",
  "sonnet",
  "haiku",
  "gpt",
] as const;
export type Family = (typeof FAMILIES)[number];

/** The family of a model the app has words for. */
export function familyOf(model: EngineModel): Family | null {
  const parts = familyId(model).split("-");
  return FAMILIES.find((family) => parts.includes(family)) ?? null;
}

/** The strongest of `levels` that is not above `wanted`, or the weakest. */
export function nearest(levels: readonly Level[], wanted: Level): Level | null {
  const below = levels.filter((level) => LEVELS.indexOf(level) <= LEVELS.indexOf(wanted));
  return below.at(-1) ?? levels[0] ?? null;
}

/** The id that asks for `model` at `wanted`, or near it; in the middle when nothing is. */
export function idAt(model: EngineModel, wanted: Level | null): string {
  const level = nearest(model.levels, wanted ?? "medium");
  const found = model.ids.find((each) => each.level === level) ?? model.ids[0];
  return found?.id ?? model.name;
}

/** What says the model an agent runs on, on the computer and on the phone. */
export type Running = Partial<Pick<Bot, "agentModel" | "modelVersion" | "modelInUse">>;

/** The model an agent of another engine runs on, chosen or the engine's own. */
export const runningId = (on: Running): string | null =>
  on.agentModel ?? on.modelVersion ?? on.modelInUse ?? null;

/** What `engine` listed the last time it was read; `null` before that. */
export function listOf(models: ClaudeModels | null, engine: AgentKind): AgentModel[] | null {
  // A Botloft older than the app does not tell them here.
  return models?.engines?.find((each) => each.agent === engine)?.models ?? null;
}

/** `models` with a new list of `agent`. */
export function withList(
  models: ClaudeModels | null,
  agent: AgentKind,
  list: AgentModel[],
): ClaudeModels {
  const before = models ?? {
    models: [],
    checkedAt: null,
    news: [],
    updateError: null,
    codexUpdateError: null,
    engines: [],
  };
  const others = (before.engines ?? []).filter((each) => each.agent !== agent);
  return { ...before, engines: [...others, { agent, models: list }] };
}

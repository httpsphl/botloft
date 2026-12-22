// The Claude models the owner chooses from (spec 53.3): what Claude Code
// lists for the account, or the families everyone has until it did.

import type { Messages } from "../i18n";
import { modelName, runningVersion } from "./models";
import type { Bot, BotModel, ClaudeModel } from "./protocol.gen";

export interface ModelChoice {
  value: BotModel;
  /** The version it runs on today; `null` when Claude Code did not say. */
  id: string | null;
  name: string;
  /** One of the versions shown folded, after the others. */
  older: boolean;
}

/** What an agent is on, from the computer or from the phone. */
export type On = { model: BotModel } & Partial<Pick<Bot, "modelVersion" | "modelInUse">>;
type Words = Messages["chat"]["model"];

const BEFORE_THE_LIST: BotModel[] = ["default", "fable", "opus", "sonnet", "haiku"];

/** The choices, with the one `on` is on even when nothing lists it any more. */
export function modelChoices(
  list: readonly ClaudeModel[] | undefined,
  words: Words,
  on?: On,
): ModelChoice[] {
  const choices = list?.length
    ? list.map((model) => ({
        value: model.value,
        id: model.id,
        name: listedName(model, words),
        older: model.older,
      }))
    : BEFORE_THE_LIST.map((value) => ({
        value,
        id: null,
        name: modelLabel(value, words),
        older: false,
      }));
  if (!choices.some((choice) => choice.value === "default")) {
    choices.unshift({ value: "default", id: null, name: words.planDefault, older: false });
  }
  const chosen = on && chosenModel(choices, on);
  if (chosen && !choices.some((choice) => choice.value === chosen)) {
    choices.push({ value: chosen, id: chosen, name: modelLabel(chosen, words), older: true });
  }
  return choices;
}

function listedName(model: ClaudeModel, words: Words): string {
  if (model.value === "default") {
    return words.planDefault;
  }
  const name = model.id === null ? null : modelName(model.id);
  // An id in a form the app does not read: Claude Code's own name for it.
  return name === null || name === model.id ? model.name || modelName(model.value) : name;
}

/** How a model reads where there is no list: "Opus", "Opus 5.5". */
export function modelLabel(model: BotModel, words: Words): string {
  return model === "default" ? words.planDefault : modelName(model);
}

/**
 * The choice an agent is on. One that follows a family and stayed on an
 * older version is on that version, not on what the family runs today.
 */
export function chosenModel(choices: readonly ModelChoice[], on: On): BotModel {
  if (on.model === "default") {
    return "default";
  }
  const same = choices.find((choice) => choice.value === on.model);
  if (same && (!on.modelVersion || same.id === null || same.id === on.modelVersion)) {
    return same.value;
  }
  const held = on.modelVersion ?? on.model;
  const others = choices.filter((choice) => choice.value !== "default");
  const found =
    others.find((choice) => choice.id === held) ??
    // An agent may ask for a model by the name shown ("Opus 5.6").
    others.find((choice) => choice.name.toLowerCase() === held.toLowerCase());
  return found?.value ?? held;
}

/** Whether picking `choice` changes anything for an agent. */
export function changesModel(choice: ModelChoice, on: On): boolean {
  return (
    choice.value !== on.model ||
    (choice.id !== null && !!on.modelVersion && choice.id !== on.modelVersion)
  );
}

/** What a choice means for the agent, in one line. */
export function choiceHint(choice: ModelChoice, words: Words, name: string, on: On): string {
  const { hints } = words;
  if (choice.value === "default") {
    const version = runningVersion(on);
    const chosen = on.model === "default";
    if (chosen && version && choice.id !== null && choice.id !== version) {
      return hints.defaultStayed(name, modelName(version), modelName(choice.id));
    }
    const now = choice.id ?? (chosen ? version : null);
    return hints.default(name, now && modelName(now));
  }
  if (choice.value === choice.id) {
    return hints.version(name);
  }
  const family = hints.families[choice.value as keyof typeof hints.families];
  return family ? family(name) : hints.other(name, choice.name);
}

/** The choices for a select field, the older versions in a group of their own. */
export function modelOptions(choices: readonly ModelChoice[], words: Words) {
  return [
    ...choices.filter((choice) => !choice.older),
    ...choices.filter((choice) => choice.older),
  ].map(({ value, name, older }) => ({
    value,
    label: name,
    ...(older && { group: words.older }),
  }));
}

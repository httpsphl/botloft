// The models of one engine in the phone's sheet (spec 28.16): Claude's as
// the computer lists them, and those of Antigravity and Codex, each with
// what it is for.

import type { ReactNode } from "react";
import { purposeOf } from "../features/models/purpose";
import { useT } from "../i18n";
import {
  type EngineModel,
  engineModels,
  idAt,
  modelOf,
  type OtherEngine,
  runningId,
} from "../lib/engineModels";
import {
  choiceHint,
  chosenModel,
  type ModelChoice,
  modelChoices,
  type On,
} from "../lib/modelChoices";
import type { AgentModel, PhoneAgent } from "../lib/protocol.gen";
import { Choice } from "./Choice";
import type { PickedModel } from "./ModelSection";

interface Rows {
  agent: PhoneAgent;
  name: string;
  disabled: boolean;
  pick(picked: PickedModel): void;
}

/** On another engine it is on none of them, whatever it was on before. */
const ELSEWHERE: On = { model: "default" };

export function ClaudeRows({ agent, name, disabled, pick }: Rows) {
  const m = useT().chat.model;
  const here = agent.agent === "claude";
  const on = here ? agent : ELSEWHERE;
  const choices = modelChoices(agent.models, m, on);
  const current = here ? chosenModel(choices, on) : null;
  const older = choices.filter((choice) => choice.older);
  const row = (choice: ModelChoice) => (
    <Choice
      key={choice.value}
      group="agent-model"
      checked={choice.value === current}
      disabled={disabled}
      label={choice.name}
      hint={choiceHint(choice, m, name, on)}
      onPick={() => pick({ on: { agent: "claude", model: choice.value }, called: choice.name })}
    />
  );
  return (
    <>
      {choices.filter((choice) => !choice.older).map(row)}
      <Older inUse={older.some((choice) => choice.value === current)}>{older.map(row)}</Older>
    </>
  );
}

export function EngineRows({
  agent,
  name,
  disabled,
  pick,
  engine,
  list,
}: Rows & { engine: OtherEngine; list: AgentModel[] }) {
  const t = useT();
  const m = t.chat.agentModel;
  const here = agent.agent === engine;
  const models = engineModels(list);
  const chosen = here ? (agent.agentModel ?? null) : null;
  const on = modelOf(models, chosen);
  // On the engine's default it stays on the one it ran on (spec 53.8).
  const held = here && chosen === null ? (agent.modelVersion ?? null) : null;
  const heldName = held && modelOf(models, held)?.model.name;
  // The effort it has goes along, where the model takes it.
  const now = here ? modelOf(models, runningId(agent))?.level : null;
  const effort = now ?? (agent.effort === "default" ? null : agent.effort);
  const row = (model: EngineModel) => (
    <Choice
      key={model.ids[0]?.id ?? model.name}
      group="agent-model"
      checked={on?.model === model}
      disabled={disabled}
      label={model.name}
      hint={purposeOf(t, name, model)}
      onPick={() => pick({ on: { agent: engine, model: idAt(model, effort) }, called: model.name })}
    />
  );
  return (
    <>
      <Choice
        group="agent-model"
        checked={here && chosen === null}
        disabled={disabled}
        label={m.short}
        hint={held ? m.defaultHeld(name, heldName ?? held) : m.defaultHint(name)}
        onPick={() => pick({ on: { agent: engine }, called: m.short })}
      />
      {models.filter((model) => !model.older).map(row)}
      <Older inUse={on?.model.older ?? false}>
        {models.filter((model) => model.older).map(row)}
      </Older>
      {/* Chosen before and not on the list any more: it is still its model. */}
      {chosen && !on && (
        <Choice
          group="agent-model"
          checked
          disabled={disabled}
          label={chosen}
          hint={m.gone}
          onPick={() => {}}
        />
      )}
    </>
  );
}

function Older({ inUse, children }: { inUse: boolean; children: ReactNode[] }) {
  const m = useT().chat.model;
  if (children.length === 0) {
    return null;
  }
  return (
    <details open={inUse}>
      <summary className="flex min-h-12 items-center px-3 text-ink-soft">{m.older}</summary>
      {children}
    </details>
  );
}

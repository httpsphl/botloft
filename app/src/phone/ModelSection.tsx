// The model an agent runs on, in its sheet on the phone (spec 28.16, 53.3):
// the computer's list, with the older versions folded.

import type { ReactNode } from "react";
import { useT } from "../i18n";
import { choiceHint, chosenModel, type ModelChoice, modelChoices } from "../lib/modelChoices";
import type { BotModel, PhoneAgent } from "../lib/protocol.gen";
import { Choice } from "./Choice";

export function ModelSection({
  agent,
  name,
  busy,
  pick,
  said,
}: {
  agent: PhoneAgent;
  name: string;
  busy: boolean;
  /** `called` is how the model reads. */
  pick(model: BotModel, called: string): void;
  /** What the last change of the model said. */
  said: ReactNode;
}) {
  const m = useT().chat.model;
  const choices = modelChoices(agent.models, m, agent);
  const current = chosenModel(choices, agent);
  const older = choices.filter((choice) => choice.older);
  const row = (choice: ModelChoice) => (
    <Choice
      key={choice.value}
      group="agent-model"
      checked={choice.value === current}
      disabled={busy}
      label={choice.name}
      hint={choiceHint(choice, m, name, agent)}
      onPick={() => pick(choice.value, choice.name)}
    />
  );
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 font-semibold">{m.title}</legend>
      {choices.filter((choice) => !choice.older).map(row)}
      {older.length > 0 && (
        <details open={older.some((choice) => choice.value === current)}>
          <summary className="flex min-h-12 items-center px-3 text-ink-soft">{m.older}</summary>
          {older.map(row)}
        </details>
      )}
      <p className="px-3 pt-1 text-muted text-xs">{m.cost}</p>
      {said}
    </fieldset>
  );
}

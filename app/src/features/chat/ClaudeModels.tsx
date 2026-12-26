// Claude's models in the chat's menu (spec 53.3): what Claude Code lists for
// the account, the older versions folded.

import { useT } from "../../i18n";
import {
  changesModel,
  choiceHint,
  chosenModel,
  type ModelChoice,
  type On,
} from "../../lib/modelChoices";
import type { Bot } from "../../lib/protocol.gen";
import { useModelChoices } from "../models/useModelChoices";
import { OlderModels } from "./OlderModels";
import { PickerOption } from "./PickerOption";
import type { Pick } from "./useChooseModel";

export interface ModelsProps {
  bot: Bot;
  /** The menu is open: the list is asked for again. */
  open: boolean;
  /** They cannot be picked now: the agent works on another engine. */
  waits: boolean;
  onPick(pick: Pick): void;
}

/** On another engine it is on none of them, whatever it was on before. */
const ELSEWHERE: On = { model: "default" };

export function ClaudeModels({ bot, open, waits, onPick }: ModelsProps) {
  const m = useT().chat.model;
  const here = bot.agent === "claude";
  const on = here ? bot : ELSEWHERE;
  const choices = useModelChoices(on, open);
  const current = here ? chosenModel(choices, on) : null;
  const older = choices.filter((choice) => choice.older);

  const option = (choice: ModelChoice) => (
    <PickerOption
      key={choice.value}
      name={choice.name}
      hint={choiceHint(choice, m, bot.name, on)}
      checked={choice.value === current}
      disabled={waits}
      onSelect={() => {
        // The one it is on already only closes the menu.
        const changes = !here || changesModel(choice, bot);
        onPick({ engine: "claude", model: choice.value, name: choice.name, changes });
      }}
    />
  );

  return (
    <>
      {choices.filter((choice) => !choice.older).map(option)}
      <OlderModels inUse={older.some((choice) => choice.value === current)}>
        {older.map(option)}
      </OlderModels>
    </>
  );
}

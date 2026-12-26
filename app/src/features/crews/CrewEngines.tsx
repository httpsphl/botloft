// Where the agents of a new crew run (spec 30.6): its chief, and the ones a
// template brings, which may be on another engine.

import { useT } from "../../i18n";
import { modelOptions } from "../../lib/modelChoices";
import type { AgentKind, BotModel } from "../../lib/protocol.gen";
import { SelectField } from "../../ui/Field";
import { RunsOnField } from "../bots/RunsOnField";
import { useModelChoices } from "../models/useModelChoices";

export interface CrewRuns {
  chief: AgentKind;
  team: AgentKind;
  /** The chief's model, only for Claude Code: another engine's models are
   *  its own, picked in the chief's chat. */
  chiefModel: BotModel;
}

interface Props {
  runs: CrewRuns;
  onChange(runs: CrewRuns): void;
  /** Whether a template brings agents besides the chief. */
  hasTeam: boolean;
}

export function CrewEngines({ runs, onChange, hasTeam }: Props) {
  const t = useT();
  const words = t.crews.dialog;
  const models = useModelChoices();
  return (
    <>
      <RunsOnField
        label={words.chiefRunsOn}
        engine={runs.chief}
        onChange={(chief) => onChange({ ...runs, chief })}
      />
      {hasTeam && (
        <RunsOnField
          label={words.teamRunsOn}
          engine={runs.team}
          onChange={(team) => onChange({ ...runs, team })}
        />
      )}
      {runs.chief === "claude" && (
        <SelectField
          label={words.chiefModel}
          value={runs.chiefModel}
          onChange={(event) => onChange({ ...runs, chiefModel: event.target.value })}
          options={modelOptions(models, t.chat.model)}
        />
      )}
    </>
  );
}

/** The chief's engine and model, as `crews.create` takes them. */
export function chiefRuns({ chief, chiefModel }: CrewRuns) {
  const own = chief === "claude" && chiefModel !== "default";
  return { agent: chief, ...(own && { model: chiefModel }) };
}

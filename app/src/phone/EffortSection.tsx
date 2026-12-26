// How much an agent thinks before it answers, in its sheet on the phone
// (spec 28.16): the levels its model takes, on every engine.

import type { ReactNode } from "react";
import { useT } from "../i18n";
import { effortOf } from "../lib/effort";
import type { Level } from "../lib/engineModels";
import { modelLabel } from "../lib/modelChoices";
import { modelName, runningVersion } from "../lib/models";
import type { PhoneAgent } from "../lib/protocol.gen";
import type { AgentChange } from "./agentTalk";
import { Choice } from "./Choice";

export function EffortSection({
  agent,
  name,
  busy,
  pick,
  said,
}: {
  agent: PhoneAgent;
  name: string;
  busy: boolean;
  /** `called` is how the level reads. */
  pick(change: AgentChange, called: string): void;
  /** What the last change of the effort said. */
  said: ReactNode;
}) {
  const t = useT();
  const e = t.chat.effort;
  const list = agent.engines?.find((each) => each.agent === agent.agent)?.models ?? null;
  const at = effortOf(agent, list);
  const version = agent.agent === "claude" ? runningVersion(agent) : null;
  const model = version ? modelName(version) : at.model;
  if (at.unavailable) {
    return <p className="text-muted text-sm">{e.none(name, model ?? e.thisModel)}</p>;
  }
  if (at.levels.length < 2) {
    return null;
  }
  const { recommended } = at;
  const own = agent.agent === "claude" ? modelLabel(agent.model, t.chat.model) : e.thisModel;
  // Where each level is a model of its own there is no recommended one.
  const levelsAreModels = agent.agent === "agy";
  const change = (level: Level): AgentChange => {
    const id = at.idFor(level);
    return id ? { runsOn: { agent: agent.agent, model: id } } : { effort: level };
  };
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 font-semibold">{e.title}</legend>
      {!levelsAreModels && (
        <Choice
          group="agent-effort"
          checked={!at.moved}
          disabled={busy}
          label={e.useRecommended}
          hint={recommended ? e.recommendedFor(model ?? own) : e.unknown(name)}
          onPick={() =>
            pick({ effort: "default" }, recommended ? e.names[recommended] : e.recommended)
          }
        />
      )}
      {at.levels.map((level) => (
        <Choice
          key={level}
          group="agent-effort"
          checked={(levelsAreModels || at.moved) && at.chosen === level}
          disabled={busy}
          label={
            <>
              {e.names[level]}
              {level === recommended && (
                <span className="ml-2 font-normal text-muted text-xs">{e.recommended}</span>
              )}
            </>
          }
          hint={e.hints[level](name)}
          onPick={() => pick(change(level), e.names[level])}
        />
      ))}
      <p className="px-3 pt-1 text-muted text-xs">{e.cost}</p>
      {said}
    </fieldset>
  );
}

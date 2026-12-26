// What an agent runs on, in its sheet on the phone (spec 28.16, 53.3,
// 53.8): the models of every engine it can go on with, each under its logo,
// with the older versions folded. An older computer changes only Claude's.

import type { ReactNode } from "react";
import { EngineLogo } from "../features/engines/EngineLogo";
import { useT } from "../i18n";
import type { AgentKind, PhoneAgent, PhoneRunsOn } from "../lib/protocol.gen";
import { ClaudeRows, EngineRows } from "./ModelRows";

/** A model the owner picked; `called` is how it reads. */
export interface PickedModel {
  on: PhoneRunsOn;
  called: string;
}

export function ModelSection({
  agent,
  name,
  busy,
  working,
  pick,
  said,
}: {
  agent: PhoneAgent;
  name: string;
  busy: boolean;
  /** Another engine waits until the agent is done. */
  working: boolean;
  pick(picked: PickedModel): void;
  /** What the last change of the model said. */
  said: ReactNode;
}) {
  const t = useT();
  const m = t.chat.model;
  const engines = agent.engines ?? [{ agent: "claude" as AgentKind, models: [] }];
  const told = engines.length > 1 || agent.agent !== "claude";
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 font-semibold">{m.title}</legend>
      {engines.map(({ agent: engine, models }) => {
        const waits = working && engine !== agent.agent;
        const props = { agent, name, disabled: busy || waits, pick };
        const called = t.bots.dialog.agent.engine[engine];
        return (
          // biome-ignore lint/a11y/useSemanticElements: the fieldset around it is the form's group
          <div key={engine} role="group" aria-label={called} className="flex flex-col">
            {told && (
              <p className="flex items-center gap-2 px-3 pt-3 pb-1 font-medium text-ink-soft text-sm">
                <EngineLogo engine={engine} size={16} />
                {called}
              </p>
            )}
            {waits && (
              <p className="px-3 pb-1 text-muted text-xs">{t.bots.dialog.agent.working(name)}</p>
            )}
            {engine === "claude" ? (
              <ClaudeRows {...props} />
            ) : (
              <EngineRows {...props} engine={engine} list={models} />
            )}
          </div>
        );
      })}
      <p className="px-3 pt-1 text-muted text-xs">{m.cost}</p>
      {said}
    </fieldset>
  );
}

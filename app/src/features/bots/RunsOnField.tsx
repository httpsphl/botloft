// Where an agent about to be made runs (spec 30.6), on the cards and dialogs
// that make one. The dialog of one agent has its own, with what each engine
// is like (EngineField.tsx).

import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { SelectField } from "../../ui/Field";
import { useEngines } from "./useEngines";

interface Props {
  /** "Runs on" when absent. */
  label?: string;
  engine: AgentKind;
  onChange(engine: AgentKind): void;
}

/** Nothing to choose with one engine on. */
export function RunsOnField({ label, engine, onChange }: Props) {
  const words = useT().bots.dialog.agent;
  const engines = useEngines();
  if (engines.length < 2) {
    return null;
  }
  return (
    <SelectField
      label={label ?? words.title}
      value={engine}
      onChange={(event) => onChange(event.target.value as AgentKind)}
      options={engines.map((value) => ({ value, label: words.engine[value] }))}
    />
  );
}

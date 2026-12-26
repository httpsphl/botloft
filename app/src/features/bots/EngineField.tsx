// "Runs on" in an agent's dialog (spec 30.5): which engine a new agent is made
// on, or the one an agent goes on with.

import { useT } from "../../i18n";
import type { AgentKind, Bot } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { SelectField } from "../../ui/Field";
import { COMPANY } from "../engines/company";
import { useEngines } from "./useEngines";

interface Props {
  /** The agent being changed; none for a new one. */
  bot: Bot | undefined;
  engine: AgentKind;
  onChange(engine: AgentKind): void;
}

/** Nothing to choose with one engine on. */
export function EngineField({ bot, engine, onChange }: Props) {
  const words = useT().bots.dialog.agent;
  const on = useEngines();
  const state = useApp((app) => (bot ? app.bots[bot.id]?.state : undefined));
  // One switched off since stays the agent's own, until it goes to another.
  const engines = bot && !on.includes(bot.agent) ? [...on, bot.agent] : on;
  if (engines.length < 2) {
    return null;
  }
  const working = state === "busy" || state === "needs_approval";
  const changed = bot !== undefined && engine !== bot.agent;
  const notes = [
    changed && words.changes(bot.name),
    changed && words.goesTo(COMPANY[engine]),
    (!bot || changed) && engine === "agy" && words.experimental,
    (!bot || changed) && engine === "codex" && words.experimentalCodex,
  ].filter((note) => note !== false);
  return (
    <div className="flex flex-col gap-2">
      <SelectField
        label={words.title}
        value={engine}
        disabled={working}
        onChange={(event) => onChange(event.target.value as AgentKind)}
        options={engines.map((value) => ({ value, label: words.names[value] }))}
        hint={bot && working ? words.working(bot.name) : undefined}
      />
      {notes.length > 0 && (
        <div
          role="note"
          className="flex flex-col gap-1.5 rounded-lg bg-sunken p-2.5 text-ink-soft text-xs"
        >
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
    </div>
  );
}

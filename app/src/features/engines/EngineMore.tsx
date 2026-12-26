// Folded under an engine's card (spec 30.6): where it was found, what the
// computer answered when it was not, the path for someone who put it
// somewhere else (mise, npm, a folder of their own), and its updates.

import { useState } from "react";
import { useT } from "../../i18n";
import type { AgentCheck } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { attempt } from "../../ui/toast";
import { UpdatesToggle } from "./EngineUpdates";

export function EngineMore({ check }: { check: AgentCheck }) {
  const t = useT();
  const e = t.engines;
  const api = useApi();
  const system = useApp((state) => state.system);
  const putSystem = useApp((state) => state.putSystem);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const name = t.bots.dialog.agent.engine[check.agent];

  const save = async (path: string) => {
    setBusy(true);
    const saved = await attempt(e.pathFailed, async () => {
      const next = await api.call("agents.setPath", { agent: check.agent, path });
      if (system) {
        putSystem({
          ...system,
          agentChecks: system.agentChecks.map((have) => (have.agent === next.agent ? next : have)),
        });
      }
    });
    setBusy(false);
    if (saved) {
      setText("");
    }
  };

  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-muted text-xs hover:text-ink-soft">{e.more}</summary>
      <div className="mt-3 flex flex-col gap-4">
        <UpdatesToggle check={check} />
        <div className="flex flex-col gap-2">
          {check.path !== null && (
            <p className="break-words text-ink-soft text-xs" data-selectable>
              {e.pathFound(check.path)}
            </p>
          )}
          {check.error && (
            <p className="break-words font-mono text-ink-soft text-xs" data-selectable>
              {check.error}
            </p>
          )}
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={e.path(name)}
                value={text}
                placeholder={e.pathPlaceholder}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <Button disabled={busy || text.trim() === ""} onClick={() => save(text)}>
              {e.pathSave}
            </Button>
          </div>
          <p className="text-muted text-xs leading-relaxed">{e.pathHint}</p>
          <div>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => save("")}>
              {e.pathForget}
            </Button>
          </div>
        </div>
      </div>
    </details>
  );
}

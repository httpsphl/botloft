// How much an agent may do without asking (spec 7.4), from its sheet on the
// phone: only with the PIN's powers (28.5), after the PIN again if it was
// typed long ago, and asking first before it may do anything, as on the
// computer. Without the powers it shows the mode and how to get them.

import { type ReactNode, useState } from "react";
import { useT } from "../i18n";
import type { PermissionMode, PhoneAgent } from "../lib/protocol.gen";
import { Choice } from "./Choice";
import { usePowers } from "./powers";
import { ConfirmSheet } from "./shell/ConfirmSheet";

const MODES: PermissionMode[] = ["auto", "default", "accept_edits", "plan"];

export function ModeChoices({
  agent,
  name,
  busy,
  pick,
  said,
}: {
  agent: PhoneAgent;
  name: string;
  busy: boolean;
  pick(mode: PermissionMode): void;
  /** What the last change of the mode said. */
  said: ReactNode;
}) {
  const t = useT();
  const m = t.chat.mode;
  const powers = usePowers();
  const [confirming, setConfirming] = useState(false);
  const current = agent.mode;
  if (current === undefined) {
    return null;
  }

  const choose = async (mode: PermissionMode) => {
    if (mode !== current && (await powers.confirm())) {
      pick(mode);
    }
  };

  return (
    <fieldset className="flex flex-col">
      <legend className="px-3 pb-1 font-medium text-sm">{m.title}</legend>
      {!powers.on ? (
        <div className="flex flex-col gap-1 px-3">
          <p className="font-semibold">{m.names[current]}</p>
          <p className="text-muted text-sm">{m.hints[current](name)}</p>
          <p className="pt-1 text-ink-soft text-sm">
            {powers.pin ? t.phonePowers.modeOffHere : t.phonePowers.modeNeedsPin}
          </p>
        </div>
      ) : (
        <>
          {MODES.map((mode) => (
            <Choice
              key={mode}
              group="mode"
              checked={current === mode}
              disabled={busy}
              label={m.names[mode]}
              hint={m.hints[mode](name)}
              onPick={() => void choose(mode)}
            />
          ))}
          <Choice
            group="mode"
            danger
            checked={current === "bypass_permissions"}
            disabled={busy}
            label={m.names.bypass_permissions}
            hint={m.hints.bypass_permissions(name)}
            onPick={() => setConfirming(true)}
          />
        </>
      )}
      {said}
      {confirming && (
        <ConfirmSheet
          title={m.bypassTitle(name)}
          confirmLabel={m.turnOn}
          onConfirm={() => choose("bypass_permissions")}
          onClose={() => setConfirming(false)}
        >
          {m.bypassBody(name)} {m.bypassRisk} {m.bypassAdvice}
        </ConfirmSheet>
      )}
    </fieldset>
  );
}

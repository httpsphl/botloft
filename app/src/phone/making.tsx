// What creating an agent or a routine from the phone shares (spec 28.19):
// fields at a thumb's size, what stands in for them without the PIN's
// powers, and the send, which asks for the PIN again when it is not fresh.

import { type ReactNode, useId, useState } from "react";
import { type Messages, useT } from "../i18n";
import { Callout } from "../ui/Callout";
import type { Creation } from "./createTalk";
import type { PhoneApi } from "./phoneApi";
import { type Powers, usePowers } from "./powers";
import type { Acted } from "./turnTalk";

/** A field's control: 16 px text, so the phone does not zoom in on it. */
export const fieldClass =
  "min-h-12 w-full rounded-xl border border-line-strong bg-panel px-3 py-2.5 text-base text-ink outline-none focus:border-accent disabled:opacity-60";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string | undefined;
  /** The control, given the id its label points to. */
  children(id: string): ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-ink-soft text-sm">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-muted text-sm">{hint}</p>}
    </div>
  );
}

/** Why the computer made nothing, in words. */
export function refusal(t: Messages, reason: string | undefined): string {
  const schedule = t.routines.dialog.reasons as Record<string, string>;
  const ours = t.phoneCreate.failed;
  return (reason && (schedule[reason] ?? ours[reason])) || (ours.failed ?? "");
}

export interface Making {
  powers: Powers;
  busy: boolean;
  /** Why the last try made nothing. */
  said: string | null;
  /** What was made, or null when nothing was. */
  make(what: Creation): Promise<Acted | null>;
}

export function useMaking(api: PhoneApi): Making {
  const t = useT();
  const powers = usePowers();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const make = async (what: Creation): Promise<Acted | null> => {
    setSaid(null);
    if (!(await powers.confirm())) {
      return null;
    }
    setBusy(true);
    try {
      const acted = await api.create(what);
      if (!acted.ok) {
        setSaid(refusal(t, acted.reason));
        return null;
      }
      return acted;
    } finally {
      setBusy(false);
    }
  };
  return { powers, busy, said, make };
}

/** In place of the fields while the phone may not create: why, and what to do. */
export function NoPowers({ powers, title }: { powers: Powers; title: string }) {
  const w = useT().phoneCreate;
  return (
    <Callout title={title}>
      <p className="text-base">{powers.pin ? w.offHere : w.needsPin}</p>
    </Callout>
  );
}

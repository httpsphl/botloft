// Settings > Instructions for all (spec 7.10): what the owner writes for
// every agent to follow. Saved with a button, not as the owner types: each
// save starts the available agents again so they read it.

import { useState } from "react";
import { useT } from "../../i18n";
import { FIELD_LIMITS } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { TextArea } from "../../ui/Field";
import { LoadError } from "../../ui/LoadError";
import { attempt, notify } from "../../ui/toast";
import { Section } from "./settingsParts";

export function InstructionsSettings() {
  const words = useT().instructions;
  const api = useApi();
  // What the agents have now; `null` until it is read. A failed read leaves
  // it `null`, so nothing can be saved over the owner's real instructions.
  const { value, error, retry, set } = useRead(() => api.call("instructions.get"), [], {
    none: noneOn({ text: "" }),
  });
  const saved = value?.text ?? null;
  // What the owner typed; `null` while the box shows what is saved.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved ?? "";
  const [saving, setSaving] = useState(false);

  const changed = saved !== null && text.trim() !== saved;
  const tooLong = text.length > FIELD_LIMITS.instructions;

  const save = async () => {
    setSaving(true);
    const done = await attempt(words.saveFailed, async () => {
      const result = await api.call("instructions.set", { text });
      set({ text: result.text });
      setDraft(null);
    });
    setSaving(false);
    if (done) {
      notify(words.saved);
    }
  };

  return (
    <Section title={words.page}>
      <p className="text-ink-soft text-sm">{words.intro}</p>
      {saved === null && error !== null ? (
        <LoadError title={words.loadFailed} error={error} onRetry={retry} />
      ) : (
        <>
          <TextArea
            label={words.label}
            value={text}
            rows={10}
            max={FIELD_LIMITS.instructions}
            placeholder={words.placeholder}
            disabled={saved === null}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div>
            <Button variant="primary" disabled={!changed || tooLong || saving} onClick={save}>
              {words.save}
            </Button>
          </div>
        </>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted hover:text-ink-soft">
          {words.howItWorks}
        </summary>
        <p className="mt-1 text-ink-soft leading-relaxed">{words.explain}</p>
      </details>
    </Section>
  );
}

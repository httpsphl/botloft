// Whether Botloft keeps an engine up to date (spec 53.6, 53.8), on its card,
// and why the last update did not work, as the engine said it. Claude Code's
// everywhere but on a server, where it comes with Botloft's own image (spec
// 42.11); Codex's only when OpenAI's own installer put it there.

import { useT } from "../../i18n";
import type { AgentCheck } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { Details } from "../../ui/Details";
import { Toggle } from "../account/settingsParts";
import { useDaemonSettings } from "../account/useDaemonSettings";

/** The setting of `check`'s engine, or null when there is none to change. */
function useUpdates(check: AgentCheck) {
  const m = useT().models;
  const { settings, change } = useDaemonSettings();
  const onServer = useApp((state) => state.system?.server ?? false);
  const claudeError = useApp((state) => state.models?.updateError ?? null);
  const codexError = useApp((state) => state.models?.codexUpdateError ?? null);
  // An older Botloft has neither setting.
  if (check.agent === "claude" && !onServer && settings?.updateClaude !== undefined) {
    return {
      words: m.updates,
      on: settings.updateClaude,
      error: claudeError,
      set: (on: boolean) => change({ updateClaude: on }),
    };
  }
  if (check.agent === "codex" && check.updatable && settings?.updateCodex !== undefined) {
    return {
      words: m.codexUpdates,
      on: settings.updateCodex,
      error: codexError,
      set: (on: boolean) => change({ updateCodex: on }),
    };
  }
  return null;
}

export function UpdatesToggle({ check }: { check: AgentCheck }) {
  const updates = useUpdates(check);
  if (!updates) {
    return null;
  }
  const { words, on, set } = updates;
  return (
    <Toggle label={words.label} hint={on ? words.on : words.off} checked={on} onChange={set} />
  );
}

export function UpdatesFailure({ check }: { check: AgentCheck }) {
  const updates = useUpdates(check);
  if (!updates?.on || !updates.error) {
    return null;
  }
  return (
    <div className="mt-2">
      <Callout tone="warn" title={updates.words.failed}>
        <Details>{updates.error}</Details>
      </Callout>
    </div>
  );
}

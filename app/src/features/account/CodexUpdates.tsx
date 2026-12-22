// Settings, "Agents", under where Codex is: whether Botloft keeps it up to
// date (spec 53.8), and why the last update did not work, as it said it.
// Only for a Codex that OpenAI's own installer put there.

import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { Details } from "../../ui/Details";
import { Toggle } from "./settingsParts";
import { useDaemonSettings } from "./useDaemonSettings";

export function CodexUpdates() {
  const u = useT().models.codexUpdates;
  const { settings, change } = useDaemonSettings();
  const error = useApp((state) => state.models?.codexUpdateError ?? null);
  // An older Botloft does not have the setting.
  if (settings?.updateCodex === undefined) {
    return null;
  }
  return (
    <>
      <Toggle
        label={u.label}
        hint={settings.updateCodex ? u.on : u.off}
        checked={settings.updateCodex}
        onChange={(on) => change({ updateCodex: on })}
      />
      {settings.updateCodex && error && (
        <Callout tone="warn" title={u.failed}>
          <Details>{error}</Details>
        </Callout>
      )}
    </>
  );
}

// Settings, "Agents": whether Botloft keeps Claude Code up to date (spec
// 53.6), and why the last update did not work, as Claude Code said it.

import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { Details } from "../../ui/Details";
import { Section, Toggle } from "./settingsParts";
import { useDaemonSettings } from "./useDaemonSettings";

export function ClaudeUpdates() {
  const u = useT().models.updates;
  const { settings, change } = useDaemonSettings();
  const error = useApp((state) => state.models?.updateError ?? null);
  // On a server it comes with Botloft's own image (spec 42.11).
  const onServer = useApp((state) => state.system?.server ?? false);
  // An older Botloft does not have the setting.
  if (onServer || settings?.updateClaude === undefined) {
    return null;
  }
  return (
    <Section title={u.title}>
      <Toggle
        label={u.label}
        hint={settings.updateClaude ? u.on : u.off}
        checked={settings.updateClaude}
        onChange={(on) => change({ updateClaude: on })}
      />
      {settings.updateClaude && error && (
        <Callout tone="warn" title={u.failed}>
          <Details>{error}</Details>
        </Callout>
      )}
    </Section>
  );
}

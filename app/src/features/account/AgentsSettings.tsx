// Settings, "Agents" (spec 15.1): what every agent follows, how they behave
// while they work and when they sleep, and the engines they run on.

import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import { useApp } from "../../store/context";
import { Select } from "../../ui/Select";
import { AgentPrograms } from "./AgentPrograms";
import { ClaudeUpdates } from "./ClaudeUpdates";
import { InstructionsSettings } from "./InstructionsSettings";
import { Field, Section, Toggle } from "./settingsParts";
import { useDaemonSettings } from "./useDaemonSettings";

const NO_AGENTS: AgentKind[] = [];
/** The times the owner chooses from, in minutes; 0 never (spec 7.7). */
const SLEEP_CHOICES = [15, 30, 60, 0] as const;

export function AgentsSettings() {
  const t = useT();
  const s = t.settings;
  const followBot = usePref(prefs.followBot);
  const { settings, change } = useDaemonSettings();
  const enabledAgents = useApp((state) => state.system?.enabledAgents ?? NO_AGENTS);
  return (
    <>
      <InstructionsSettings />
      <Section title={s.agentsWork}>
        <Toggle
          label={s.followBot}
          hint={followBot ? s.followBotOn : s.followBotOff}
          checked={followBot}
          onChange={prefs.followBot.set}
        />
        <Field label={s.sleepAfter} hint={s.sleepAfterHint}>
          <div className="max-w-xs">
            <Select
              label={s.sleepAfter}
              value={String(settings?.sleepAfterMinutes ?? 30)}
              options={SLEEP_CHOICES.map((minutes) => ({
                value: String(minutes),
                label: s.sleepAfterChoices[minutes],
              }))}
              onChange={(minutes) => change({ sleepAfterMinutes: Number(minutes) })}
            />
          </div>
        </Field>
      </Section>
      <ClaudeUpdates />
      <Section title={s.experimentalAgents}>
        <Toggle
          label={s.showExperimental}
          hint={settings?.showExperimentalAgents ? s.showExperimentalOn : s.showExperimentalOff}
          checked={settings?.showExperimentalAgents ?? false}
          disabled={!settings}
          onChange={(on) => change({ showExperimentalAgents: on })}
        />
        {settings?.showExperimentalAgents && <AgentPrograms />}
      </Section>
      {settings && enabledAgents.length > 1 && (
        <Section title={s.defaultAgent}>
          <Select
            label={s.defaultAgent}
            value={settings.defaultAgent}
            options={enabledAgents.map((agent) => ({
              value: agent,
              label: t.bots.dialog.agent.names[agent],
            }))}
            onChange={(agent) => change({ defaultAgent: agent })}
          />
          <p className="text-muted text-xs leading-relaxed">{s.defaultAgentHint}</p>
        </Section>
      )}
    </>
  );
}

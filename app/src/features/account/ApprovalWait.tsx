// On Settings > Permissions (spec 15.1): how long a request for permission
// waits for the owner before it is denied (spec 10.1).

import { useT } from "../../i18n";
import { Choices } from "../../ui/Choices";
import { Field, Section } from "./settingsParts";
import { useDaemonSettings } from "./useDaemonSettings";

/** The waits offered, in minutes; one set by hand in config.toml joins them. */
const WAITS = [15, 30, 60, 120, 240, 480];

export function ApprovalWait() {
  const s = useT().settings;
  const { settings, change } = useDaemonSettings();
  if (!settings) {
    return null;
  }
  const current = settings.approvalWaitMinutes;
  const waits = WAITS.includes(current) ? WAITS : [...WAITS, current].sort((a, b) => a - b);
  return (
    <Section title={s.approvalWait}>
      <Field label={s.approvalWait} hint={s.approvalWaitHint}>
        <Choices<number>
          label={s.approvalWait}
          value={current}
          options={waits.map((minutes) => ({ value: minutes, label: s.waitFor(minutes) }))}
          onChange={(minutes) => change({ approvalWaitMinutes: minutes })}
        />
      </Field>
    </Section>
  );
}

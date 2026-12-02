// Settings, "General" (spec 15.1): the language, how a message is sent, and
// what Botloft does in the background and when Windows starts (42.6). On a
// server, what needs this computer's screen or power stays out.

import {
  LOCALES,
  type LocaleChoice,
  setLocaleChoice,
  systemLocale,
  useLocale,
  useT,
} from "../../i18n";
import { SYSTEM } from "../../lib/system";
import { prefs, usePref } from "../../shell/prefs";
import { useServer } from "../../shell/server";
import { useApp } from "../../store/context";
import { Select } from "../../ui/Select";
import { Section, Toggle } from "./settingsParts";
import { useDaemonSettings } from "./useDaemonSettings";

export function GeneralSettings() {
  const t = useT();
  const s = t.settings;
  const enterSends = usePref(prefs.enterSends);
  const whenClosed = usePref(prefs.whenClosed);
  const tray = usePref(prefs.tray);
  const openAtSignIn = usePref(prefs.openAtSignIn);
  const nearClock = whenClosed === "keep" && tray;
  const { settings, change } = useDaemonSettings();
  // Elsewhere, closing this window or this computer's power do not touch the agents.
  const onServer = useApp((state) => state.system?.server ?? false);
  const elsewhere = useServer() !== null || onServer;
  const startWithWindows = settings?.startWithWindows ?? true;
  const { choice: locale } = useLocale();
  const systemName = LOCALES.find((entry) => entry.id === systemLocale())?.name ?? "English";
  const languages: { value: LocaleChoice; label: string }[] = [
    { value: "system", label: t.shell.language.system(systemName) },
    ...LOCALES.map((entry) => ({ value: entry.id as LocaleChoice, label: entry.name })),
  ];

  return (
    <>
      <Section title={s.language}>
        <Select label={s.language} value={locale} options={languages} onChange={setLocaleChoice} />
      </Section>
      <Section title={s.chat}>
        <Toggle
          label={s.enterSends}
          hint={enterSends ? s.enterSendsOn : s.enterSendsOff}
          checked={enterSends}
          onChange={prefs.enterSends.set}
        />
      </Section>
      <Section title={s.background}>
        {!elsewhere && (
          <Toggle
            label={s.keepWorking}
            hint={whenClosed === "keep" ? s.keepWorkingOn : s.keepWorkingOff}
            checked={whenClosed === "keep"}
            onChange={(on) => prefs.whenClosed.set(on ? "keep" : "stop")}
          />
        )}
        {(whenClosed === "keep" || elsewhere) && (
          <Toggle
            label={s.tray}
            hint={tray ? s.trayOn : s.trayOff}
            checked={tray}
            onChange={prefs.tray.set}
          />
        )}
        {!elsewhere && (
          <Toggle
            label={s.startWithSystem(SYSTEM)}
            hint={startWithWindows ? s.startWithSystemOn(SYSTEM) : s.startWithSystemOff}
            checked={startWithWindows}
            disabled={!settings}
            onChange={(on) => change({ startWithWindows: on })}
          />
        )}
        {!elsewhere && startWithWindows && settings && (
          <Toggle
            label={s.openAtSignIn(SYSTEM)}
            hint={
              openAtSignIn
                ? s.openAtSignInOn(SYSTEM)
                : nearClock
                  ? s.openAtSignInNearClock
                  : s.openAtSignInOff
            }
            checked={openAtSignIn}
            onChange={prefs.openAtSignIn.set}
          />
        )}
        {!elsewhere && (
          <Toggle
            label={s.keepAwake}
            hint={s.keepAwakeHint}
            checked={settings?.keepAwake ?? true}
            disabled={!settings}
            onChange={(on) => change({ keepAwake: on })}
          />
        )}
      </Section>
    </>
  );
}

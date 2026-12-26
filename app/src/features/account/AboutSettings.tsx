// Settings, "About": the versions, for when something needs reporting, a
// way to look for a new Botloft now instead of waiting for the title bar,
// and Botloft's license with the licenses of what it includes (spec 15.5).

import { FileText, RefreshCw, Scale } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { AppUpdate } from "../../lib/host";
import { useApp, useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { EngineMarks } from "../engines/EngineMarks";
import { shortVersion } from "../engines/engineFacts";
import { UpdateDialog } from "../updates/UpdateButton";
import { WhatsNewButton } from "../whatsNew/WhatsNew";
import { Section } from "./settingsParts";

/** In the public repository; the installer carries the same two files. */
export const LICENSE_URL = "https://github.com/httpsphl/botloft/blob/main/LICENSE";
export const NOTICES_URL = "https://github.com/httpsphl/botloft/blob/main/THIRD-PARTY-NOTICES.md";

type Check =
  | { stage: "idle" }
  | { stage: "checking" }
  | { stage: "latest" }
  | { stage: "found"; update: AppUpdate }
  | { stage: "failed" };

export function AboutSettings() {
  const t = useT();
  const s = t.settings;
  const host = useHost();
  const system = useApp((state) => state.system);
  const [check, setCheck] = useState<Check>({ stage: "idle" });
  const [open, setOpen] = useState(false);

  const look = () => {
    setCheck({ stage: "checking" });
    host.checkForUpdate().then(
      (update) => setCheck(update ? { stage: "found", update } : { stage: "latest" }),
      () => setCheck({ stage: "failed" }),
    );
  };

  const said = {
    idle: null,
    checking: s.checking,
    latest: s.upToDate,
    found: check.stage === "found" ? s.updateFound(check.update.version) : null,
    failed: s.checkFailed,
  }[check.stage];

  return (
    <>
      <Section title={s.about}>
        <ul className="text-ink-soft text-sm leading-relaxed" data-selectable>
          {system && <li>{s.botloft(system.daemonVersion)}</li>}
          {system?.agentChecks.map(
            ({ agent, version }) =>
              version && (
                <li
                  key={agent}
                >{`${t.bots.dialog.agent.engine[agent]} ${shortVersion(version)}`}</li>
              ),
          )}
          {system?.account.claude?.email && <li>{system.account.claude.email}</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          {check.stage === "found" ? (
            <Button variant="primary" onClick={() => setOpen(true)}>
              {s.seeUpdate}
            </Button>
          ) : (
            <Button icon={RefreshCw} onClick={look} disabled={check.stage === "checking"}>
              {s.checkUpdates}
            </Button>
          )}
          <WhatsNewButton />
          <p role="status" className="text-muted text-sm">
            {said}
          </p>
        </div>
        {open && check.stage === "found" && (
          <UpdateDialog update={check.update} onClose={() => setOpen(false)} />
        )}
        <p className="text-muted text-sm">{s.licenseNote}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            icon={Scale}
            onClick={() => attempt(s.openFailed, () => host.openUrl(LICENSE_URL))}
          >
            {s.license}
          </Button>
          <Button
            variant="ghost"
            icon={FileText}
            onClick={() => attempt(s.openFailed, () => host.openUrl(NOTICES_URL))}
          >
            {s.thirdParty}
          </Button>
        </div>
      </Section>
      <EngineMarks />
    </>
  );
}

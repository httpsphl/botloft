// Getting Claude Code when it is missing (spec 15.2): one button runs its
// official installer in a window of its own, Botloft waits until it finds
// Claude Code, and then opens the sign-in by itself, so the owner never
// types a command. The setup page stays as a way out.

import { Download, ExternalLink } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import type { SystemStatus } from "../../lib/protocol.gen";
import { useApi, useAppStore, useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Details } from "../../ui/Details";
import { attempt } from "../../ui/toast";
import { useClaudeSignIn } from "./SignIn";

/** Claude Code's official install page. */
export const CLAUDE_CODE_SETUP = "https://code.claude.com/docs/en/setup";

/** How long to wait for the daemon to find Claude Code once installed. */
const FIND_TRIES = 30;
const FIND_EVERY_MS = 1000;

type InstallState =
  | { stage: "idle" }
  | { stage: "installing" }
  | { stage: "signing" }
  | { stage: "failed"; error: string | null };

/** What to do when bots cannot start because Claude Code is missing or unusable. */
export function ClaudeCodeHelp({ error }: { error: string }) {
  const c = useT().onboarding.claudeCode;
  const host = useHost();
  const api = useApi();
  const store = useAppStore();
  const { signIn } = useClaudeSignIn();
  const [state, setState] = useState<InstallState>({ stage: "idle" });

  const install = async () => {
    setState({ stage: "installing" });
    try {
      if (!(await host.installClaude())) {
        setState({ stage: "failed", error: null });
        return;
      }
      let system: SystemStatus = await api.call("system.refresh");
      for (let tries = 0; system.claudeVersion === null && tries < FIND_TRIES; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, FIND_EVERY_MS));
        system = await api.call("system.refresh");
      }
      store.setState({ system });
      if (system.claudeVersion === null) {
        setState({ stage: "failed", error: system.runtimeError });
        return;
      }
      if (system.claudeSignedIn !== true && system.claudePath) {
        setState({ stage: "signing" });
        await signIn(system.claudePath);
      }
      setState({ stage: "idle" });
    } catch (failure) {
      setState({ stage: "failed", error: errorText(failure) });
    }
  };

  const busy = state.stage === "installing" || state.stage === "signing";
  return (
    <div>
      <p>{c.help}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" icon={Download} onClick={install} disabled={busy}>
          {state.stage === "installing"
            ? c.installing
            : state.stage === "signing"
              ? c.signingIn
              : c.installNow}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={ExternalLink}
          onClick={() => attempt(c.openFailed, () => host.openUrl(CLAUDE_CODE_SETUP))}
        >
          {c.install}
        </Button>
      </div>
      {busy && (
        <p role="status" className="mt-2 text-xs">
          {state.stage === "installing" ? c.installingNote : c.signingInNote}
        </p>
      )}
      {state.stage === "failed" && (
        <Callout tone="danger" title={c.failedTitle}>
          {c.failedBody}
          {state.error && <Details>{state.error}</Details>}
        </Callout>
      )}
      <Details>{error}</Details>
    </div>
  );
}

// The help to get an engine working (spec 30.6): install it, update it or
// sign in to it, whichever it needs next. Where the app cannot open a window
// on Botloft's computer (a server), the command to run there instead.

import { Download, ExternalLink, LogIn, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import type { AgentCheck, AgentKind } from "../../lib/protocol.gen";
import { useServer } from "../../shell/server";
import { useApi, useApp, useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Details } from "../../ui/Details";
import { attempt } from "../../ui/toast";
import { CopyCommand } from "../server/CopyCommand";
import {
  GUIDES,
  installCommand,
  needsHelp,
  type Stage,
  signInCommand,
  updateCommand,
} from "./engineFacts";
import { type SetupState, useEngineSetup } from "./useEngineSetup";

/** Botloft runs on another computer: a window opened here would not reach it. */
export function useElsewhere(): { elsewhere: boolean; onServer: boolean } {
  const onServer = useApp((state) => state.system?.server ?? false);
  const away = useServer() !== null;
  return { elsewhere: away || onServer, onServer };
}

/** What `stage` asks for; nothing when the engine is ready. */
export function EngineSetup({
  engine,
  check,
  stage,
}: {
  engine: AgentKind;
  check: AgentCheck | undefined;
  stage: Stage;
}) {
  const t = useT();
  const e = t.engines.setup;
  const setup = useEngineSetup(engine);
  const { elsewhere, onServer } = useElsewhere();
  const name = t.bots.dialog.agent.engine[engine];
  const path = check?.path ?? null;
  // The stage may already be past what is still running or just failed.
  if (!needsHelp(stage) && setup.state === null) {
    return null;
  }
  const running = setup.state?.stage === "running" ? setup.state.step : null;

  if (elsewhere) {
    const command =
      stage === "signedOut"
        ? signInCommand(engine, onServer)
        : !onServer
          ? null
          : stage === "old"
            ? updateCommand(engine)
            : installCommand(engine);
    return (
      <div className="mt-2 flex flex-col items-start gap-2 text-ink-soft text-sm">
        {command && (
          <div className="flex w-full flex-col gap-1.5">
            <p>{e.inTerminal}</p>
            <CopyCommand command={command} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <LookAgain />
          {stage !== "signedOut" && <Guide engine={engine} />}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {stage === "signedOut" || running === "signIn" ? (
          <Button
            variant="primary"
            size="sm"
            icon={LogIn}
            disabled={running !== null || path === null}
            onClick={() => path !== null && setup.signIn(path)}
          >
            {running === "signIn" ? e.signingIn : e.signIn(t.engines.account[engine])}
          </Button>
        ) : stage === "old" && path !== null ? (
          <Button
            variant="primary"
            size="sm"
            icon={RefreshCw}
            disabled={running !== null}
            onClick={() => setup.update(path)}
          >
            {running === "update" ? e.updating : e.update(name)}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            icon={Download}
            disabled={running !== null}
            onClick={() => setup.install()}
          >
            {running === "install" ? e.installing : e.install(name)}
          </Button>
        )}
        {stage !== "signedOut" && running === null && (
          <>
            <LookAgain />
            <Guide engine={engine} />
          </>
        )}
      </div>
      <SetupNews engine={engine} state={setup.state} />
    </div>
  );
}

/** What to do while a window is open, and what to do when it did not work. */
export function SetupNews({ engine, state }: { engine: AgentKind; state: SetupState | null }) {
  const t = useT();
  const e = t.engines.setup;
  if (state === null) {
    return null;
  }
  if (state.stage === "running") {
    const note = {
      install: e.installingNote,
      update: e.updatingNote,
      signIn: e.signingInNote(t.engines.account[engine]),
    }[state.step];
    return (
      <p role="status" className="text-ink-soft text-xs">
        {note}
      </p>
    );
  }
  const [title, body] = {
    install: [e.installFailed, e.installFailedBody],
    update: [e.updateFailed, e.updateFailedBody],
    signIn: [e.signInFailed, e.signInFailedBody],
  }[state.step];
  return (
    <Callout tone="danger" title={title ?? ""}>
      {body}
      {state.error && <Details>{state.error}</Details>}
    </Callout>
  );
}

function LookAgain() {
  const e = useT().engines.setup;
  const api = useApi();
  const putSystem = useApp((state) => state.putSystem);
  const look = () => attempt(e.lookFailed, async () => putSystem(await api.call("system.refresh")));
  return (
    <Button size="sm" onClick={look}>
      {e.lookAgain}
    </Button>
  );
}

function Guide({ engine }: { engine: AgentKind }) {
  const e = useT().engines.setup;
  const host = useHost();
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={ExternalLink}
      onClick={() => attempt(e.openFailed, () => host.openUrl(GUIDES[engine]))}
    >
      {e.guide}
    </Button>
  );
}

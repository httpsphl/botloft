// "Sign in to …" away from the engine's card: an agent that stopped for want
// of a sign-in, and the strip about Claude's (spec 7.3, 30.6).

import { LogIn } from "lucide-react";
import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { CopyCommand } from "../server/CopyCommand";
import { SetupNews, useElsewhere } from "./EngineSetup";
import { signInCommand } from "./engineFacts";
import { checkOf } from "./useEngineCheck";
import { useEngineSetup } from "./useEngineSetup";

/** Nothing while the engine's program is not known. */
export function EngineSignIn({ engine }: { engine: AgentKind }) {
  const e = useT().engines;
  const { state, signIn } = useEngineSetup(engine);
  const { elsewhere, onServer } = useElsewhere();
  const path = useApp((app) => checkOf(app.system, engine)?.path ?? null);
  if (elsewhere) {
    return (
      <div className="mt-2 flex flex-col gap-2">
        <p>{e.setup.inTerminal}</p>
        <CopyCommand command={signInCommand(engine, onServer)} />
      </div>
    );
  }
  if (path === null) {
    return null;
  }
  const waiting = state?.stage === "running";
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <Button
        variant="primary"
        size="sm"
        icon={LogIn}
        disabled={waiting}
        onClick={() => signIn(path)}
      >
        {waiting ? e.setup.signingIn : e.setup.signIn(e.account[engine])}
      </Button>
      <SetupNews engine={engine} state={state} />
    </div>
  );
}

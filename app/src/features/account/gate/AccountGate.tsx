// The account gate (spec 47.7): Botloft opens asking the owner to sign in,
// with Google or a link by e-mail. Once in, the key of the copies (from the
// owner's Drive, another computer, or the recovery code) and, on a computer
// with no agents yet, the agents come back by themselves.

import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { useHost } from "../../../store/context";
import { Button } from "../../../ui/Button";
import { LoadError } from "../../../ui/LoadError";
import { CloudKey } from "../CloudKey";
import { CloudSignIn } from "../CloudSignIn";
import type { useCloud } from "../useCloud";
import { GateRestore } from "./GateRestore";

type Cloud = ReturnType<typeof useCloud>;

export function AccountGate({
  phase,
  cloud,
  onDone,
}: {
  phase: "signin" | "setup";
  cloud: Cloud;
  onDone(): void;
}) {
  const g = useT().gate;
  const host = useHost();
  const { status } = cloud;

  // Opened with Windows and waiting near the clock: the owner must see this.
  // Opened again by itself behind another window, they saw it already.
  useEffect(() => {
    host
      .openedAs()
      .catch(() => "front" as const)
      .then((opened) => {
        if (opened !== "hidden" && opened !== "behind") {
          return host.window.show();
        }
      })
      .catch(() => {});
  }, [host]);

  if (!status) {
    return null;
  }
  return (
    <main className="grid min-h-0 flex-1 overflow-y-auto bg-canvas p-6">
      <section
        aria-labelledby="gate-title"
        className="m-auto flex w-full max-w-md flex-col gap-5 rounded-2xl border border-line bg-panel p-6 shadow-sm"
      >
        {phase === "signin" ? (
          <>
            <header className="flex flex-col gap-1.5">
              <h1 id="gate-title" className="font-semibold text-xl">
                {g.title}
              </h1>
              <p className="text-ink-soft text-sm leading-relaxed">{g.intro}</p>
            </header>
            <CloudSignIn
              intro={false}
              status={status}
              refresh={cloud.refresh}
              expired={cloud.expired}
              forgetExpired={cloud.forgetExpired}
              failure={cloud.failure}
              forgetFailure={cloud.forgetFailure}
            />
          </>
        ) : (
          <GateSetup cloud={cloud} onDone={onDone} />
        )}
      </section>
    </main>
  );
}

/** After signing in: the key, the recovery code for an e-mail account, the agents. */
function GateSetup({ cloud, onDone }: { cloud: Cloud; onDone(): void }) {
  const g = useT().gate;
  const failed = useT().account.cloud.loadFailed;
  const [keyDone, setKeyDone] = useState(false);
  // Decided once, on the server's answer: making the recovery code changes
  // the status, and the code must stay on screen until they kept it.
  const keyStep = useRef<boolean | null>(null);
  const status = cloud.status;
  if (!status || !cloud.fresh) {
    if (cloud.error !== null) {
      return (
        <>
          <span id="gate-title" className="sr-only">
            {g.reading}
          </span>
          <LoadError title={failed} error={cloud.error} onRetry={cloud.refresh} />
        </>
      );
    }
    return (
      <p id="gate-title" role="status" className="text-muted text-sm">
        {g.reading}
      </p>
    );
  }
  // The Drive keeps the key of a Google account, unless the owner did not
  // give Botloft its folder: then a recovery code, as for an e-mail account.
  const noDrive = status.withGoogle === true && status.keyInDrive === false;
  keyStep.current ??=
    status.key === "missing" ||
    (status.key === "ready" &&
      status.recovery === false &&
      (status.withGoogle !== true || noDrive));
  if (keyStep.current && !keyDone) {
    return (
      <>
        <header className="flex flex-col gap-1.5">
          <h1 id="gate-title" className="font-semibold text-xl">
            {status.key === "missing" ? g.keyTitle : g.recoveryTitle}
          </h1>
          <p className="text-ink-soft text-sm leading-relaxed">
            {status.key === "missing"
              ? g.keyIntro
              : noDrive
                ? g.recoveryIntroNoDrive
                : g.recoveryIntro}
          </p>
        </header>
        <CloudKey status={status} refresh={cloud.refresh} />
        <Button className="self-end" onClick={() => setKeyDone(true)}>
          {status.key === "ready" ? g.next : g.later}
        </Button>
      </>
    );
  }
  return <GateRestore status={status} onDone={onDone} />;
}

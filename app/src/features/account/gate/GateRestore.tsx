// The agents come back (spec 47.7): on a computer with no agents yet, the
// account's newest copy sealed with its key comes back by itself; on one
// with agents, the owner chooses. Restoring restarts Botloft, which then
// opens on the agents.

import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { when } from "../../../lib/format";
import type { CloudCopy, CloudStatus } from "../../../lib/protocol.gen";
import { crewList } from "../../../store/app";
import { assistantList } from "../../../store/assistants";
import { useApi, useApp, useHost } from "../../../store/context";
import { Button } from "../../../ui/Button";
import { Callout } from "../../../ui/Callout";
import { backupError } from "../backupError";

export function GateRestore({ status, onDone }: { status: CloudStatus; onDone(): void }) {
  const g = useT().gate;
  const reasons = useT().account.backup.reasons;
  const api = useApi();
  const host = useHost();
  const hasAgents = useApp(
    (state) => crewList(state).length > 0 || assistantList(state).length > 0,
  );
  const [offer, setOffer] = useState<CloudCopy | null>(null);
  const [bringing, setBringing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const looked = useRef(false);

  const bring = async (copy: CloudCopy) => {
    setBringing(true);
    setProblem(null);
    try {
      const { path } = await api.call("cloud.download", { id: copy.id });
      await api.call("backup.stage", { path });
      await api.call("backup.confirm");
      await host.restartDaemon();
    } catch (failure) {
      setProblem(backupError(failure, reasons));
      setBringing(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: looks once, as the step opens
  useEffect(() => {
    if (looked.current) return;
    looked.current = true;
    if (status.key !== "ready") {
      onDone();
      return;
    }
    api
      .call("cloud.copies")
      .then(({ copies }) => {
        // Sealed with the key, and from another computer: one this computer
        // sent holds what is already here.
        const newest = copies.find((copy) => copy.keyId !== undefined && !copy.fromHere);
        if (!newest) {
          onDone();
        } else if (hasAgents) {
          setOffer(newest);
        } else {
          void bring(newest);
        }
      })
      .catch(() => onDone());
  }, []);

  if (bringing) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <LoaderCircle aria-hidden size={22} className="animate-spin text-muted" />
        <p id="gate-title" role="status" className="font-medium">
          {g.bringing}
        </p>
        <p className="text-muted text-sm">{g.bringingNote}</p>
      </div>
    );
  }
  return (
    <>
      {offer && (
        <>
          <header className="flex flex-col gap-1.5">
            <h1 id="gate-title" className="font-semibold text-xl">
              {g.restoreTitle}
            </h1>
            <p className="text-ink-soft text-sm leading-relaxed">
              {g.restoreIntro(offer.device ?? g.anotherComputer, when(offer.created))}
            </p>
          </header>
          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={() => void bring(offer)}>
              {g.bringThem}
            </Button>
            <Button variant="ghost" onClick={onDone}>
              {g.keepThese}
            </Button>
          </div>
        </>
      )}
      {!offer && (
        <p id="gate-title" role="status" className="text-muted text-sm">
          {g.looking}
        </p>
      )}
      {problem && (
        <>
          <Callout tone="danger" title={g.restoreFailed}>
            {problem}
          </Callout>
          <Button className="self-end" onClick={onDone}>
            {g.later}
          </Button>
        </>
      )}
    </>
  );
}

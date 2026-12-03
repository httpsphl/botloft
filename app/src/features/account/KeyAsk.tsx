// Asking the account's other computers for the key of the copies (spec
// 47.4): this computer shows a code, the other shows the same one, and the
// owner approves there. The screen asks the daemon now and then until it is
// answered.

import { MonitorUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { CloudKeyAsk } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { backupError } from "./backupError";

/** How often the screen asks whether the other computer answered. */
const CHECK_MS = 1500;

/** "482913" as "482 913", easier to compare. */
export function spaced(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

export function KeyAsk({ onReady }: { onReady(): void }) {
  const t = useT().account.cloud;
  const k = t.key;
  const api = useApi();
  const [asking, setAsking] = useState<CloudKeyAsk | null>(null);
  const [ended, setEnded] = useState<"refused" | "expired" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!asking) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const { state } = await api.call("cloud.key_ask_check");
        if (state === "waiting") {
          return;
        }
        setAsking(null);
        if (state === "ready") {
          onReady();
        } else {
          setEnded(state);
        }
      } catch (failure) {
        setAsking(null);
        setProblem(backupError(failure, t.reasons));
      }
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [asking, api, onReady, t.reasons]);

  const ask = async () => {
    setEnded(null);
    setProblem(null);
    try {
      setAsking(await api.call("cloud.key_ask"));
    } catch (failure) {
      setProblem(backupError(failure, t.reasons));
    }
  };

  const cancel = async () => {
    await api.call("cloud.key_ask_cancel").catch(() => null);
    setAsking(null);
  };

  if (asking) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-line bg-sunken px-3 py-2.5">
        <p className="text-sm">{k.askShown}</p>
        <p className="font-mono font-semibold text-2xl tracking-widest" data-selectable>
          {spaced(asking.code)}
        </p>
        <p role="status" className="text-muted text-xs">
          {k.askWait}
        </p>
        <Button variant="ghost" className="self-start" onClick={() => void cancel()}>
          {t.cancel}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" icon={MonitorUp} className="self-start" onClick={ask}>
        {k.ask}
      </Button>
      {ended && (
        <p className="text-warn text-sm">{ended === "refused" ? k.askRefused : k.askExpired}</p>
      )}
      {problem && (
        <Callout tone="danger" title={t.failed}>
          {problem}
        </Callout>
      )}
    </div>
  );
}

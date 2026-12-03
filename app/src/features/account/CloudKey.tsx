// The key of the account's copies on this computer (spec 47.4): the recovery
// code to keep, or, when this computer lacks the key, the code to bring it,
// or starting over with a new one.

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { CloudStatus } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Confirm } from "../../ui/Confirm";
import { TextField } from "../../ui/Field";
import { backupError } from "./backupError";
import { KeyAsk } from "./KeyAsk";

export function CloudKey({ status, refresh }: { status: CloudStatus; refresh(): Promise<void> }) {
  const t = useT().account.cloud;
  const k = t.key;
  const api = useApi();
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [startingOver, setStartingOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (status.key === undefined) {
    return null;
  }

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (failure) {
      setProblem(backupError(failure, t.reasons));
    }
    setBusy(false);
  };

  const create = () =>
    run(async () => {
      setCode((await api.call("cloud.recovery_create")).code);
      setCopied(false);
      await refresh();
    });
  const use = () =>
    run(async () => {
      await api.call("cloud.recovery_use", { code: typed.trim() });
      setTyped("");
      await refresh();
    });
  const startOver = () =>
    run(async () => {
      await api.call("cloud.key_reset");
      await refresh();
    });
  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => null);
    setCopied(true);
  };

  return (
    <div className="flex flex-col gap-3 border-line border-t pt-3">
      <h4 className="flex items-center gap-1.5 font-medium text-sm">
        <KeyRound aria-hidden size={15} />
        {k.title}
      </h4>
      {status.key === "missing" ? (
        <>
          <p className="text-ink-soft text-sm leading-relaxed">{k.missing}</p>
          <KeyAsk onReady={() => void refresh()} />
          <form
            className="flex items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void use();
            }}
          >
            <div className="min-w-0 flex-1">
              <TextField
                label={k.codeLabel}
                autoComplete="off"
                spellCheck={false}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy || typed.trim().length < 32}>
              {busy ? k.using : k.useCode}
            </Button>
          </form>
          <Button
            variant="ghost"
            className="self-start"
            disabled={busy}
            onClick={() => setStartingOver(true)}
          >
            {k.startOver}
          </Button>
        </>
      ) : code ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-sunken px-3 py-2.5">
          <p className="text-sm">{k.shown}</p>
          <p className="font-mono text-base tracking-wide" data-selectable>
            {code}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => void copy(code)}>{copied ? k.copied : k.copy}</Button>
            <Button variant="ghost" onClick={() => setCode(null)}>
              {k.saved}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-ink-soft text-sm leading-relaxed">
            {status.recovery ? k.recoveryHave : k.recoveryNone}
          </p>
          <Button className="self-start" disabled={busy} onClick={create}>
            {status.recovery ? k.createAgain : k.create}
          </Button>
        </>
      )}
      {problem && (
        <Callout tone="danger" title={t.failed}>
          {problem}
        </Callout>
      )}
      {startingOver && (
        <Confirm
          title={k.startOverTitle}
          confirmLabel={k.startOverConfirm}
          onConfirm={startOver}
          onClose={() => setStartingOver(false)}
        >
          {k.startOverText}
        </Confirm>
      )}
    </div>
  );
}

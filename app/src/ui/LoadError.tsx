import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { errorText } from "../lib/api";
import { Button } from "./Button";
import { Callout } from "./Callout";
import { Details } from "./Details";

/**
 * A read that failed (spec 15.3): the plain sentence of the area, "Try
 * again", and the technical text folded under "Details". While a try that
 * returns a promise runs, the notice stays and its button waits, busy.
 */
export function LoadError({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: unknown;
  onRetry(): void | Promise<void>;
}) {
  const t = useT().common;
  const [busy, setBusy] = useState(false);
  const retry = () => {
    if (busy) {
      return;
    }
    const pending = onRetry();
    if (pending instanceof Promise) {
      setBusy(true);
      // A try that ends after the notice is gone sets nothing: React drops it.
      const done = () => setBusy(false);
      pending.then(done, done);
    }
  };
  return (
    <Callout
      tone="danger"
      title={title}
      action={
        // Not `disabled` while it waits: a disabled button drops the
        // keyboard, and whoever pressed it would be left nowhere.
        <Button
          size="sm"
          onClick={retry}
          aria-busy={busy || undefined}
          aria-disabled={busy || undefined}
          className={busy ? "pointer-events-none opacity-45" : ""}
        >
          {busy && <LoaderCircle aria-hidden size={14} className="animate-spin" />}
          {t.tryAgain}
        </Button>
      }
    >
      <Details>{errorText(error)}</Details>
    </Callout>
  );
}

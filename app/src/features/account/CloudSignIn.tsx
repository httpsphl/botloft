// Signing in (spec 27.3, 27.6, 47.3): with Google, finished in the browser,
// or with the link sent to the e-mail, and waiting for either.

import { Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, useT } from "../../i18n";
import type { CloudStatus } from "../../lib/protocol.gen";
import { useApi, useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { TextField } from "../../ui/Field";
import { backupError } from "./backupError";

/** The link can be asked for again after this long (the server holds it a minute). */
const RESEND_AFTER_MS = 60_000;

export function CloudSignIn({
  intro = true,
  status,
  refresh,
  expired,
  forgetExpired,
  failure = null,
  forgetFailure = () => {},
}: {
  /** The sentence of what the account keeps; the gate says its own. */
  intro?: boolean;
  status: CloudStatus;
  refresh(): Promise<void>;
  expired: boolean;
  forgetExpired(): void;
  /** Why the last Google sign-in did not end in the account. */
  failure?: string | null;
  forgetFailure?(): void;
}) {
  const t = useT().account.cloud;
  const { locale } = useLocale();
  const api = useApi();
  const host = useHost();
  /** Google's page, while the owner finishes there. */
  const [viaGoogle, setViaGoogle] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(false);

  // A link asked for before this screen opened still waits.
  const waiting = status.pending;

  useEffect(() => {
    if (!waiting) {
      setCanResend(false);
      setViaGoogle(null);
      return;
    }
    const timer = setTimeout(() => setCanResend(true), RESEND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const ask = async (address: string) => {
    setBusy(true);
    setProblem(null);
    forgetExpired();
    try {
      await api.call("cloud.signin", { email: address, locale });
      setSentTo(address);
      setCanResend(false);
      await refresh();
    } catch (failure) {
      setProblem(backupError(failure, t.reasons));
    }
    setBusy(false);
  };

  const cancel = async () => {
    await api.call("cloud.signin_cancel").catch(() => null);
    setSentTo(null);
    setViaGoogle(null);
    await refresh();
  };

  const google = async () => {
    setBusy(true);
    setProblem(null);
    forgetExpired();
    forgetFailure();
    try {
      const { url } = await api.call("cloud.signin_google", { locale });
      setViaGoogle(url);
      await refresh();
      await host.openUrl(url);
    } catch (failed) {
      setProblem(backupError(failed, t.reasons));
    }
    setBusy(false);
  };

  const googleFailed = failure ? (t.reasons[failure] ?? t.reasons.cloud_error) : null;

  return (
    <div className="flex flex-col gap-3">
      {intro && <p className="text-ink-soft text-sm leading-relaxed">{t.intro}</p>}
      {waiting && viaGoogle ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm">
            {t.googleWaiting}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => void host.openUrl(viaGoogle).catch(() => null)}>
              {t.googleOpenAgain}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : waiting ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm">
            {sentTo ? t.linkSent(sentTo) : t.linkWaiting}
          </p>
          <div className="flex gap-2">
            <Button disabled={busy || !canResend || !sentTo} onClick={() => sentTo && ask(sentTo)}>
              {t.resend}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {status.google && (
            <>
              <Button variant="primary" disabled={busy} onClick={() => void google()}>
                {t.google}
              </Button>
              <p className="text-muted text-xs">{t.orEmail}</p>
            </>
          )}
          <form
            className="flex items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void ask(email.trim());
            }}
          >
            <div className="min-w-0 flex-1">
              <TextField
                type="email"
                autoComplete="email"
                label={t.email}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <Button icon={Mail} type="submit" disabled={busy || !email.includes("@")}>
              {busy ? t.sendingLink : t.sendLink}
            </Button>
          </form>
        </div>
      )}
      {expired && !waiting && <p className="text-warn text-sm">{t.expired}</p>}
      {googleFailed && !waiting && <p className="text-warn text-sm">{googleFailed}</p>}
      {problem && (
        <Callout tone="danger" title={t.failed}>
          {problem}
        </Callout>
      )}
    </div>
  );
}

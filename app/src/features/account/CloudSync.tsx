// The copies that go up by themselves (spec 47.5): while the account and its
// key are here, a copy goes when something changed, at most once an hour.
// "Send now" makes one at once, sealed with the same key.

import { CloudUpload as UploadIcon } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { fileSize, when } from "../../lib/format";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { LoadError } from "../../ui/LoadError";
import { backupError } from "./backupError";
import { ProgressBar } from "./ProgressBar";
import { useAutoBackup } from "./useAutoBackup";
import { useCloudProgress } from "./useCloud";

type Outcome = { sent: string } | { failed: string } | null;

export function CloudSync({ onSent }: { onSent(): void }) {
  const t = useT().account.cloud;
  const a = t.auto;
  const api = useApi();
  const { value: status, error: readError, retry } = useAutoBackup();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const progress = useCloudProgress("upload", busy);

  const send = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const copy = await api.call("cloud.upload");
      setOutcome({ sent: fileSize(copy.size) });
      onSent();
    } catch (failure) {
      setOutcome({ failed: backupError(failure, t.reasons) });
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <h4 className="font-medium text-sm">{a.title}</h4>
      <p role="status" className="text-ok text-sm">
        {a.on}
      </p>
      <p className="text-ink-soft text-sm leading-relaxed">{t.uploadIntro}</p>
      {status === null && readError !== null && (
        <LoadError title={a.loadFailed} error={readError} onRetry={retry} />
      )}
      {status && (
        <p className="text-ink-soft text-sm">
          {status.lastOkAt !== undefined ? a.lastCopy(when(status.lastOkAt)) : a.noneYet}
          {status.nextAt !== undefined && ` ${a.next(when(status.nextAt))}`}
        </p>
      )}
      {status?.lastError && (
        <Callout tone="danger" title={a.lastFailed}>
          {t.reasons[status.lastError] ?? t.reasons.cloud_error}
        </Callout>
      )}
      <Button icon={UploadIcon} className="self-start" disabled={busy} onClick={send}>
        {busy ? t.uploading : t.upload}
      </Button>
      {busy && progress !== null && <ProgressBar value={progress} label={t.uploading} />}
      {outcome && "sent" in outcome && (
        <p role="status" className="text-ok text-sm">
          {t.uploaded(outcome.sent)}
        </p>
      )}
      {outcome && "failed" in outcome && (
        <Callout tone="danger" title={t.uploadFailed}>
          {outcome.failed}
        </Callout>
      )}
    </div>
  );
}

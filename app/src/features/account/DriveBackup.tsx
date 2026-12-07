// Settings, "Backup": the full backup in the owner's Google Drive (spec
// 47.11). Everything, the agents' folders too, goes to the app's hidden
// folder there, sealed with the account's key; any backup listed can replace
// everything on this computer. Drive's access comes from Google's page,
// which opens when Botloft holds none.

import { CloudUpload, History } from "lucide-react";
import { useCallback, useState } from "react";
import { useT } from "../../i18n";
import { fileSize } from "../../lib/format";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { backupError } from "./backupError";
import { DriveBackupList } from "./DriveBackupList";
import { ProgressBar } from "./ProgressBar";
import { Section } from "./settingsParts";
import { useCloud, useCloudTransfer } from "./useCloud";
import { type DriveAccess, DriveCancelled, useDriveAccess } from "./useDriveAccess";

type Outcome = { done: string } | { failed: string } | null;

export function DriveBackup() {
  const d = useT().account.drive;
  const { status, fresh } = useCloud();
  // Only in the account, once the server said what kind of account it is.
  if (!status?.url || !status.signedIn || !fresh) {
    return null;
  }
  // An account made with an e-mail uses the Drive of the Google account
  // with that same e-mail; the daemon checks it on the way back.
  const viaEmail = status.withGoogle === false ? status.email : undefined;
  return (
    <Section title={d.title}>
      {status.google ? (
        <DriveBackupBody viaEmail={viaEmail ?? undefined} />
      ) : (
        <p className="text-ink-soft text-sm leading-relaxed">{d.unavailable}</p>
      )}
    </Section>
  );
}

function DriveBackupBody({ viaEmail }: { viaEmail: string | undefined }) {
  const d = useT().account.drive;
  const api = useApi();
  const access = useDriveAccess();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [listing, setListing] = useState(false);
  /** Changes when a backup was just made, for the list to look again. */
  const [version, setVersion] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const closeList = useCallback(() => setListing(false), []);

  const backUp = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const made = await access.withDrive(() => api.call("drive.backup"));
      setOutcome({ done: fileSize(made.size) });
      setVersion((current) => current + 1);
    } catch (failure) {
      if (!(failure instanceof DriveCancelled)) {
        setOutcome({ failed: backupError(failure, d.reasons) });
      }
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-soft text-sm leading-relaxed">{d.intro}</p>
      {viaEmail && (
        <p className="text-ink-soft text-sm leading-relaxed">{d.emailAccount(viaEmail)}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button icon={CloudUpload} disabled={busy || restoring} onClick={() => void backUp()}>
          {busy ? d.backingUp : d.backUp}
        </Button>
        <Button icon={History} disabled={listing} onClick={() => setListing(true)}>
          {d.openList}
        </Button>
      </div>
      {access.waiting ? <GoogleWaiting access={access} /> : busy && <Sending />}
      {outcome && "done" in outcome && (
        <p role="status" className="text-ok text-sm">
          {d.done(outcome.done)}
        </p>
      )}
      {outcome && "failed" in outcome && (
        <Callout tone="danger" title={d.failed}>
          {outcome.failed}
        </Callout>
      )}
      {listing && (
        <DriveBackupList
          access={access}
          version={version}
          disabled={busy}
          onBusy={setRestoring}
          onClose={closeList}
        />
      )}
    </div>
  );
}

/** How the backup going up is doing: a quiet start, then the bytes. */
function Sending() {
  const d = useT().account.drive;
  const transfer = useCloudTransfer("upload", true);
  if (!transfer) {
    return (
      <p role="status" className="text-muted text-sm">
        {d.preparing}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <ProgressBar value={Math.min(1, transfer.sent / transfer.total)} label={d.sendingLabel} />
      <p className="text-muted text-xs">
        {d.sending(fileSize(transfer.sent), fileSize(transfer.total))}
      </p>
    </div>
  );
}

/** Google's page is open in the browser; Botloft waits for it. */
function GoogleWaiting({ access }: { access: DriveAccess }) {
  const d = useT().account.drive;
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="text-sm">
        {d.googleWaiting}
      </p>
      <div className="flex gap-2">
        <Button onClick={access.openAgain}>{d.googleOpenAgain}</Button>
        <Button variant="ghost" onClick={access.cancel}>
          {d.cancel}
        </Button>
      </div>
    </div>
  );
}

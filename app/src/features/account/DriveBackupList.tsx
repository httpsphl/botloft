// The full backups in the owner's Google Drive (spec 47.11): which computer
// made each, when and how big, to bring one down and restore it like a cloud
// copy (sealed with the account's key), or to delete it.

import { useCallback, useEffect, useState } from "react";
import { useT } from "../../i18n";
import { fileSize, when } from "../../lib/format";
import type { DriveBackup as Backup } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Confirm } from "../../ui/Confirm";
import { backupError } from "./backupError";
import { ProgressBar } from "./ProgressBar";
import { RestoreFile } from "./RestoreFile";
import { useCloudTransfer } from "./useCloud";
import { type DriveAccess, DriveCancelled } from "./useDriveAccess";

export function DriveBackupList({
  access,
  version,
  disabled,
  onBusy,
  onClose,
}: {
  access: DriveAccess;
  /** Changes when a backup was just made. */
  version: number;
  /** A backup is going up meanwhile. */
  disabled: boolean;
  /** A backup is coming down, or waits to be restored. */
  onBusy(busy: boolean): void;
  /** The owner gave up on Google's page before the list came. */
  onClose(): void;
}) {
  const d = useT().account.drive;
  const api = useApi();
  const { withDrive } = access;
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [bringing, setBringing] = useState<string | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Backup | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const transfer = useCloudTransfer("download", bringing !== null);

  const tell = useCallback(
    (failure: unknown) => {
      if (!(failure instanceof DriveCancelled)) setProblem(backupError(failure, d.reasons));
    },
    [d.reasons],
  );

  const load = useCallback(async () => {
    try {
      setBackups((await withDrive(() => api.call("drive.backups"))).backups);
    } catch (failure) {
      if (failure instanceof DriveCancelled) {
        onClose();
        return;
      }
      setBackups((now) => now ?? []);
      tell(failure);
    }
  }, [api, withDrive, tell, onClose]);

  // `version` changes when a backup was just made.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload on a new backup
  useEffect(() => {
    void load();
  }, [load, version]);

  useEffect(() => {
    onBusy(bringing !== null || file !== null);
    return () => onBusy(false);
  }, [onBusy, bringing, file]);

  const bring = async (backup: Backup) => {
    setBringing(backup.id);
    setProblem(null);
    try {
      const { path } = await withDrive(() => api.call("drive.download", { id: backup.id }));
      setFile(path);
    } catch (failure) {
      tell(failure);
    }
    setBringing(null);
  };

  const remove = async (backup: Backup) => {
    setProblem(null);
    try {
      await withDrive(() => api.call("drive.delete", { id: backup.id }));
    } catch (failure) {
      tell(failure);
    }
    await load();
  };

  const busy = disabled || bringing !== null || file !== null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium text-sm">{d.listTitle}</h4>
      <p className="text-warn text-xs leading-relaxed">{d.restoreNote}</p>
      {backups === null ? (
        !access.waiting && <p className="text-muted text-sm">{d.loading}</p>
      ) : backups.length === 0 ? (
        <p className="text-muted text-sm">{d.none}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {backups.map((backup) => (
            <li key={backup.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {backup.device
                  ? d.rowFromDevice(backup.device, when(backup.created), fileSize(backup.size))
                  : d.row(when(backup.created), fileSize(backup.size))}
                {backup.fromHere && <span className="text-muted"> · {d.fromHere}</span>}
              </span>
              <Button disabled={busy} onClick={() => void bring(backup)}>
                {bringing === backup.id ? d.bringing : d.restore}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setRemoving(backup)}>
                {d.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {bringing !== null && transfer && (
        <div className="flex flex-col gap-1.5">
          <ProgressBar
            value={Math.min(1, transfer.sent / transfer.total)}
            label={d.bringingLabel}
          />
          <p className="text-muted text-xs">
            {d.received(fileSize(transfer.sent), fileSize(transfer.total))}
          </p>
        </div>
      )}
      {file && <RestoreFile key={file} file={file} withKey onCancel={() => setFile(null)} />}
      {problem && (
        <Callout tone="danger" title={d.problem}>
          {problem}
        </Callout>
      )}
      {removing && (
        <Confirm
          title={d.removeTitle}
          confirmLabel={d.remove}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        >
          {d.removeText}
        </Confirm>
      )}
    </div>
  );
}

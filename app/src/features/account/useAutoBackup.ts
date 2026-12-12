// What the account block knows of the automatic backup (spec 27.10): its
// status, kept current by the daemon's `autobackup.changed`.

import { useEffect } from "react";
import type { AutoBackupStatus } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** What a Botloft without the automatic copies answers. */
const OFF: AutoBackupStatus = { enabled: false };

export function useAutoBackup(): Read<AutoBackupStatus> {
  const api = useApi();
  const read = useRead(() => api.call("autobackup.status"), [], { none: noneOn(OFF) });
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "autobackup.changed") {
          set(event.params);
        }
      }),
    [api, set],
  );
  return read;
}

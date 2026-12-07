// What the Settings screen knows of the account (spec 27.6): its status,
// kept current by the daemon's notifications, and how a transfer is going.
// What this computer keeps comes at once (`cloud.status_quick`), what the
// server says a moment later (`cloud.status`), so a slow server never holds
// the screen or the gate (spec 47.7).

import { useCallback, useEffect, useState } from "react";
import type { CloudDirection, CloudProgress, CloudStatus } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";

export function useCloud() {
  const api = useApi();
  const [status, setStatus] = useState<CloudStatus | null>(null);
  /** The status is the server's, not only this computer's. */
  const [fresh, setFresh] = useState(false);
  const [expired, setExpired] = useState(false);
  /** Why the last Google sign-in failed (spec 47.3). */
  const [failure, setFailure] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.call("cloud.status"));
      setFresh(true);
    } catch {
      // The screen keeps what it had.
    }
  }, [api]);

  useEffect(() => {
    let live = true;
    api
      .call("cloud.status_quick")
      // The server's answer, if it came first, stays.
      .then((quick) => live && setStatus((now) => now ?? quick))
      // An older Botloft has no quick answer: the full one comes anyway.
      .catch(() => {});
    void refresh();
    const off = api.subscribe((event) => {
      if (event.name === "cloud.signed_in") {
        setExpired(false);
        setFailure(null);
        void refresh();
      } else if (event.name === "cloud.signin_expired") {
        setExpired(true);
        void refresh();
      } else if (event.name === "cloud.signed_out") {
        void refresh();
      } else if (event.name === "cloud.signin_failed") {
        setFailure(event.params.reason);
        void refresh();
      } else if (event.name === "drive.connected" && event.params.ok) {
        // The Google account picked keeps the full backups now (spec 47.11).
        void refresh();
      }
    });
    return () => {
      live = false;
      off();
    };
  }, [api, refresh]);

  return {
    status,
    fresh,
    refresh,
    expired,
    forgetExpired: () => setExpired(false),
    failure,
    forgetFailure: () => setFailure(null),
  };
}

/** How much of a copy has gone `direction`, from 0 to 1, or null when nothing moves. */
export function useCloudProgress(direction: CloudDirection, active: boolean): number | null {
  const progress = useCloudTransfer(direction, active);
  return progress ? Math.min(1, progress.sent / progress.total) : null;
}

/** The bytes gone `direction` so far and in all, or null before the first count. */
export function useCloudTransfer(direction: CloudDirection, active: boolean): CloudProgress | null {
  const api = useApi();
  const [progress, setProgress] = useState<CloudProgress | null>(null);

  useEffect(() => {
    if (!active) {
      setProgress(null);
      return;
    }
    return api.subscribe((event) => {
      if (event.name === "cloud.progress" && event.params.direction === direction) {
        setProgress(event.params);
      }
    });
  }, [api, direction, active]);

  return active && progress && progress.total > 0 ? progress : null;
}

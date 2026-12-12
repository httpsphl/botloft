// What the Settings screen knows of the account (spec 27.6): its status,
// kept current by the daemon's notifications, and how a transfer is going.
// What this computer keeps comes at once (`cloud.status_quick`), what the
// server says a moment later (`cloud.status`), so a slow server never holds
// the screen or the gate (spec 47.7).

import { useEffect, useState } from "react";
import type { CloudDirection, CloudProgress, CloudStatus } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** What a Botloft with no cloud answers: nothing to sign in to. */
const NO_CLOUD: CloudStatus = { url: "", signedIn: false, pending: false, google: false };

export function useCloud() {
  const api = useApi();
  // The server's answer; a failed first one is shown by whoever uses it.
  const full = useRead(() => api.call("cloud.status"), [], { none: noneOn(NO_CLOUD) });
  const [quick, setQuick] = useState<CloudStatus | null>(null);
  const status = full.value ?? quick;
  /** The status is the server's, not only this computer's. */
  const fresh = full.value !== null;
  const [expired, setExpired] = useState(false);
  /** Why the last Google sign-in failed (spec 47.3). */
  const [failure, setFailure] = useState<string | null>(null);
  const refresh = full.retry;

  useEffect(() => {
    let live = true;
    api
      .call("cloud.status_quick")
      .then((answer) => live && setQuick(answer))
      // An older Botloft has no quick answer: the full one comes anyway.
      .catch(() => {});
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
    /** Why the server's answer failed, while it has not come yet (spec 15.3). */
    error: fresh ? null : full.error,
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

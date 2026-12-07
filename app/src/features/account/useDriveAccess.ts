// The Drive's access for the full backup (spec 47.11): Botloft holds it for
// an hour after the owner says yes on Google's page. A call that finds none
// (`needs_google`) opens that page, waits for `drive.connected` and is tried
// once more. `switchAccount` opens Google's account chooser, for the backups
// to go to another Google account.

import { useCallback, useEffect, useRef, useState } from "react";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { useApi, useHost } from "../../store/context";

/** The owner closed the wait for Google's page: nothing to tell. */
export class DriveCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "DriveCancelled";
  }
}

interface Waiting {
  done: Promise<void>;
  resolve(): void;
  reject(failure: unknown): void;
}

export interface DriveAccess {
  /** Google's page, while the owner finishes there. */
  waiting: string | null;
  /** Runs `call`; without the Drive's access, asks Google first and runs it again. */
  withDrive<T>(call: () => Promise<T>): Promise<T>;
  /** Google's account chooser: the account picked keeps the backups from then on. */
  switchAccount(): Promise<void>;
  openAgain(): void;
  cancel(): void;
}

function needsGoogle(failure: unknown): boolean {
  return failure instanceof RpcError && failure.reason === "needs_google";
}

export function useDriveAccess(): DriveAccess {
  const api = useApi();
  const host = useHost();
  const [waiting, setWaiting] = useState<string | null>(null);
  const pending = useRef<Waiting | null>(null);

  useEffect(() => {
    const off = api.subscribe((event) => {
      if (event.name !== "drive.connected") return;
      const wait = pending.current;
      if (!wait) return;
      pending.current = null;
      setWaiting(null);
      if (event.params.ok) {
        wait.resolve();
      } else {
        const reason = event.params.reason ?? "google_failed";
        wait.reject(new RpcError(RpcErrorCode.validation, reason, reason));
      }
    });
    return () => {
      off();
      pending.current = null;
    };
  }, [api]);

  const connect = useCallback(
    async (choose = false) => {
      // Two calls that need Google wait for the same page.
      if (pending.current) return pending.current.done;
      // Ready before Google's page opens, so a quick answer is not missed.
      let wait: Omit<Waiting, "done"> = { resolve: () => {}, reject: () => {} };
      const done = new Promise<void>((resolve, reject) => {
        wait = { resolve, reject };
      });
      pending.current = { ...wait, done };
      // Whoever waits hears the end; nobody waiting is no failure.
      done.catch(() => {});
      try {
        const { url } = await api.call("drive.connect", choose ? { choose } : {});
        setWaiting(url);
        await host.openUrl(url).catch(() => null);
      } catch (failure) {
        pending.current = null;
        setWaiting(null);
        wait.reject(failure);
      }
      await done;
    },
    [api, host],
  );

  const withDrive = useCallback(
    async <T>(call: () => Promise<T>): Promise<T> => {
      try {
        return await call();
      } catch (failure) {
        if (!needsGoogle(failure)) throw failure;
      }
      await connect();
      return call();
    },
    [connect],
  );

  const switchAccount = useCallback(() => connect(true), [connect]);

  const cancel = useCallback(() => {
    const wait = pending.current;
    pending.current = null;
    setWaiting(null);
    wait?.reject(new DriveCancelled());
  }, []);

  const openAgain = useCallback(() => {
    if (waiting) void host.openUrl(waiting).catch(() => null);
  }, [host, waiting]);

  return { waiting, withDrive, switchAccount, openAgain, cancel };
}

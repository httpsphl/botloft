// What the Settings screen knows of the phones (spec 28.5): their status,
// kept current by the daemon's notifications, and the time left on a code.

import { useEffect, useState } from "react";
import type { MobileStatus } from "../../lib/protocol.gen";
import { isSignedOut, noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** No phone, as a Botloft without the phone or an owner outside the account has. */
const NONE: MobileStatus = { relay: "off", phones: [], powers: false };

export function useMobile() {
  const api = useApi();
  const { value, error, retry, set } = useRead(() => api.call("mobile.status"), [], {
    none: noneOn(NONE, isSignedOut),
  });
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "mobile.changed") {
          set(event.params);
        }
      }),
    [api, set],
  );
  return { status: value, error, retry, refresh: retry };
}

/** Seconds left until `expiresAt`, counted down each second; 0 when it is past. */
export function useSecondsLeft(expiresAt: number | undefined): number {
  const [seconds, setSeconds] = useState(() => secondsUntil(expiresAt));
  useEffect(() => {
    setSeconds(secondsUntil(expiresAt));
    const timer = setInterval(() => setSeconds(secondsUntil(expiresAt)), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);
  return seconds;
}

function secondsUntil(at: number | undefined): number {
  return at === undefined ? 0 : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/** "4:32". */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

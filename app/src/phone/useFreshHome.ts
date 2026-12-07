// The Home asks for its numbers again while it shows (spec 28.15).

import { useEffect } from "react";
import type { PhoneApi, PhoneState } from "./phoneApi";

/** How long the Home waits after an agent starts or stops before asking again. */
const SETTLE_MS = 1500;

/**
 * The Home's numbers are asked for again when it shows, when the page comes
 * back to the front, and a moment after an agent starts or stops working.
 */
export function useFreshHome(api: PhoneApi, state: PhoneState, showing: boolean) {
  const working = state.chats.filter((line) => line.state === "busy").length;
  const online = state.link === "online";
  // biome-ignore lint/correctness/useExhaustiveDependencies: an agent that starts or stops asks again
  useEffect(() => {
    if (!showing || !online) {
      return;
    }
    const timer = setTimeout(() => void api.askHome(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [api, showing, online, working]);
  useEffect(() => {
    if (!showing) {
      return;
    }
    const onShow = () => {
      if (document.visibilityState === "visible") {
        void api.askHome();
      }
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [api, showing]);
}

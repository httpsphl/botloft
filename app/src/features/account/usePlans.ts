// How much of each plan is used (spec 8.13), read when the usage opens and
// again every minute while it stays open. Until the answer comes, and when
// it does not, it is what the agents told while they worked.

import { useEffect, useState } from "react";
import type { AgentUsage } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";

const EACH_MS = 60_000;
/** Stable, for a selector: a new array each time would render in a loop. */
const NO_USAGE: AgentUsage[] = [];

export function usePlans(): { entries: AgentUsage[]; reading: boolean } {
  const api = useApi();
  const claude = useApp((state) => state.system?.usage ?? null);
  const others = useApp((state) => state.system?.agentUsage ?? NO_USAGE);
  const [read, setRead] = useState<AgentUsage[] | null>(null);
  const [reading, setReading] = useState(true);

  useEffect(() => {
    let alive = true;
    const look = async () => {
      const plans = await api.call("usage.plans").catch(() => null);
      if (alive) {
        // One that failed leaves the last one.
        setRead((before) => plans ?? before);
        setReading(false);
      }
    };
    void look();
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") {
        void look();
      }
    }, EACH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api]);

  const told: AgentUsage[] = claude ? [{ agent: "claude", plan: null, usage: claude }] : [];
  const entries = (read ?? [...told, ...others]).filter((entry) => entry.usage.windows.length > 0);
  return { entries, reading };
}

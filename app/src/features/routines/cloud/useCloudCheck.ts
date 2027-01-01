// What keeps a routine from running in Claude's cloud (spec 54.4), asked
// again as the owner changes it. Only the newest answer counts.

import { useEffect, useState } from "react";
import type { CloudCheck, CloudCheckParams } from "../../../lib/protocol.gen";
import { useApi } from "../../../store/context";

/** How long the owner stops typing before it asks. */
const PAUSE_MS = 300;

export interface CheckState {
  /** `null` while the first one is on its way. */
  check: CloudCheck | null;
  failed: boolean;
  again(): void;
}

/** `null` asks nothing: the routine stays on the computer. */
export function useCloudCheck(params: CloudCheckParams | null): CheckState {
  const api = useApi();
  const [check, setCheck] = useState<CloudCheck | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const key = params && JSON.stringify(params);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks again
  useEffect(() => {
    if (!key) {
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api.call("routines.cloudCheck", JSON.parse(key) as CloudCheckParams).then(
        (found) => {
          if (current) {
            setCheck(found);
            setFailed(false);
          }
        },
        () => {
          if (current) {
            setFailed(true);
          }
        },
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, key, round]);

  return { check, failed, again: () => setRound((before) => before + 1) };
}

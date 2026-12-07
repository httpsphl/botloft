// What the owner does to a followed thing (spec 49.4). Each returns its
// promise; the component shows what is pending and what failed.

import { useMemo } from "react";
import type { BotloftApi } from "../../lib/api";
import type {
  RoutineId,
  RoutineRun,
  Tracker,
  TrackerId,
  TrackerState,
} from "../../lib/protocol.gen";
import { useApi } from "../../store/context";

export interface TrackerActions {
  /** Pause or take up again (active), or end (done). */
  setState(trackerId: TrackerId, state: TrackerState): Promise<Tracker>;
  /** The owner saw what needed attention. */
  seen(trackerId: TrackerId): Promise<Tracker>;
  /** Takes it off the list for good. */
  archive(trackerId: TrackerId): Promise<Tracker>;
  /** Checks now, through the tracker's routine; the run says whether it started. */
  runNow(routineId: RoutineId): Promise<RoutineRun>;
}

export function trackerActions(api: BotloftApi): TrackerActions {
  return {
    setState: (trackerId, state) => api.call("trackers.setState", { trackerId, state }),
    seen: (trackerId) => api.call("trackers.seen", { trackerId }),
    archive: (trackerId) => api.call("trackers.archive", { trackerId }),
    runNow: (routineId) => api.call("routines.runNow", { routineId }),
  };
}

export function useTrackerActions(): TrackerActions {
  const api = useApi();
  return useMemo(() => trackerActions(api), [api]);
}

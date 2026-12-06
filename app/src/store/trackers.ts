// Things the main assistant follows (spec 49.4): loaded with the rest and
// kept current by `tracker.changed`, which carries the whole tracker.

import type { Tracker, TrackerId } from "../lib/protocol.gen";
import type { AppState } from "./app";

/** Adds or replaces a tracker; an archived one leaves the store. */
export function withTracker(state: AppState, tracker: Tracker): Partial<AppState> {
  const { [tracker.id]: _, ...rest } = state.trackers;
  return { trackers: tracker.archivedAt === null ? { ...rest, [tracker.id]: tracker } : rest };
}

export function trackersById(list: Tracker[]): Record<TrackerId, Tracker> {
  return Object.fromEntries(
    list.filter((tracker) => tracker.archivedAt === null).map((tracker) => [tracker.id, tracker]),
  );
}

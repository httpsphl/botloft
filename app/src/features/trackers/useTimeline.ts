// One tracker's timeline (spec 49.4): newest first, a page at a time, and
// the first page read again when the tracker changes. The daemon's order is
// kept as it comes: entries of one millisecond stay as they were written.

import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../../lib/api";
import type { Tracker, TrackerUpdate } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";

export const TIMELINE_PAGE = 20;

/** One more than is shown, to know whether anything older is left. */
const ASKED = TIMELINE_PAGE + 1;

export interface Timeline {
  /** Newest first, no entry twice. */
  entries: TrackerUpdate[];
  /** True while something older than the last entry is left to read. */
  hasMore: boolean;
  /** True while a page is being read. */
  loading: boolean;
  error: string | null;
  /** Reads the next page of older entries. */
  more(): Promise<void>;
}

interface Held {
  entries: TrackerUpdate[];
  hasMore: boolean;
}

/** The newest page read again: it goes first, and what was held follows. */
export function withNewest(held: Held, page: TrackerUpdate[]): Held {
  const shown = page.slice(0, TIMELINE_PAGE);
  const extra = page[TIMELINE_PAGE];
  if (!extra) {
    // The page was everything there is.
    return { entries: shown, hasMore: false };
  }
  if (!held.entries.some((entry) => entry.id === extra.id)) {
    // The page does not reach what was held (or nothing was): joining
    // them would leave a hole, so the older ones are read again on demand.
    return { entries: shown, hasMore: true };
  }
  // The entry past the page is already held: what lies beyond it is known.
  const ids = new Set(shown.map((entry) => entry.id));
  const entries = [...shown, ...held.entries.filter((entry) => !ids.has(entry.id))];
  return { entries, hasMore: held.hasMore };
}

/** A page of older entries, after what is held. */
export function withOlder(held: Held, page: TrackerUpdate[]): Held {
  const ids = new Set(held.entries.map((entry) => entry.id));
  const older = page.slice(0, TIMELINE_PAGE).filter((entry) => !ids.has(entry.id));
  return { entries: [...held.entries, ...older], hasMore: page.length > TIMELINE_PAGE };
}

const NOTHING: Held = { entries: [], hasMore: false };

export function useTimeline(tracker: Tracker): Timeline {
  const api = useApi();
  const trackerId = tracker.id;
  const [held, setHeld] = useState<Held>(NOTHING);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  const reading = useRef(false);
  last.current = held.entries[held.entries.length - 1]?.id ?? null;

  // First page: on mount, and whenever the tracker changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new updatedAt is the trigger
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.call("trackers.updates", { trackerId, limit: ASKED }).then(
      (page) => {
        if (!alive) {
          return;
        }
        setHeld((now) => withNewest(now, page));
        setError(null);
        setLoading(false);
      },
      (e) => {
        if (alive) {
          setError(errorText(e));
          setLoading(false);
        }
      },
    );
    return () => {
      alive = false;
    };
  }, [api, trackerId, tracker.updatedAt]);

  const more = useCallback(async () => {
    const before = last.current;
    if (reading.current || before === null) {
      return;
    }
    reading.current = true;
    setLoading(true);
    try {
      const page = await api.call("trackers.updates", { trackerId, before, limit: ASKED });
      setHeld((now) => withOlder(now, page));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      reading.current = false;
      setLoading(false);
    }
  }, [api, trackerId]);

  return { entries: held.entries, hasMore: held.hasMore, loading, error, more };
}

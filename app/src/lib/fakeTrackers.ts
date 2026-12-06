// The fake daemon's `trackers.*` methods (spec 49.4): trackers kept in
// memory. A tracker's routine does each check in the real daemon; here
// nothing is checked until a test or the preview calls `report`.

import type { FakeBotloft, Handlers } from "./fake";
import { conflict, notFound } from "./fakeRules";
import type {
  BotId,
  Routine,
  Schedule,
  Tracker,
  TrackerId,
  TrackerKind,
  TrackerState,
  TrackerUpdate,
  UpdateLevel,
} from "./protocol.gen";

/** The main assistant's tool to follow something for the owner (spec 49.4). */
export const TRACK_TOOL = "mcp__botloft__track";

const HOUR = 60 * 60_000;

type TrackerMethods = Extract<keyof Handlers, `trackers.${string}`>;

/** What a tracker is made from: the routine's fields and the tracker's own. */
export interface NewTracker {
  botId: BotId;
  title: string;
  kind: TrackerKind;
  check: string;
  schedule: Schedule;
  category?: string | null;
  timezone?: string;
}

/** One entry of a timeline, as a test or a seed writes it. */
export interface NewUpdate {
  text: string;
  note?: string | null;
  level?: UpdateLevel;
  /** Defaults to the fake's now. */
  at?: number;
}

/** A tracker as it stood when a test or a seed adds it, with its timeline. */
export interface SeededTracker extends NewTracker {
  state?: TrackerState;
  status?: string;
  attention?: boolean;
  checkedAt?: number | null;
  changedAt?: number | null;
  /** Written in this order; `trackers.updates` returns them newest first. */
  updates?: NewUpdate[];
}

/** What a check found, for `report`. */
export interface Report {
  status: string;
  /** The timeline entry; defaults to the status. */
  text?: string;
  note?: string | null;
  /** Defaults to "change", or "attention" when `attention` is set. */
  level?: UpdateLevel;
  attention?: boolean;
}

export class FakeTrackers {
  readonly trackers = new Map<TrackerId, Tracker>();
  readonly updates = new Map<TrackerId, TrackerUpdate[]>();
  /** True while this class changes a routine itself. */
  private own = false;

  constructor(private readonly fake: FakeBotloft) {}

  handlers(): Pick<Handlers, TrackerMethods> {
    return {
      "trackers.list": ({ botId }) =>
        [...this.trackers.values()]
          .map((tracker) => ({ ...tracker }))
          .filter(
            (tracker) =>
              tracker.archivedAt === null && (botId === undefined || tracker.botId === botId),
          ),
      "trackers.setState": ({ trackerId, state }) => {
        const tracker = this.tracker(trackerId);
        if (tracker.state === "done" && state === "done") {
          return { ...tracker };
        }
        if (state === "done") {
          this.end(tracker, "");
        } else {
          this.take(tracker, state);
        }
        return this.changed(tracker);
      },
      "trackers.seen": ({ trackerId }) => {
        const tracker = this.tracker(trackerId, false);
        tracker.attention = false;
        return this.changed(tracker);
      },
      "trackers.archive": ({ trackerId }) => {
        const tracker = this.tracker(trackerId, false);
        if (tracker.archivedAt === null) {
          if (tracker.state !== "done") {
            this.end(tracker, "");
          }
          tracker.archivedAt = this.fake.now;
        }
        return this.changed(tracker);
      },
      "trackers.updates": ({ trackerId, before, limit }) => {
        // Kept in the order written; the newest comes first.
        const all = [...(this.updates.get(this.tracker(trackerId, false).id) ?? [])].reverse();
        const from = before === undefined ? 0 : all.findIndex((update) => update.id === before) + 1;
        return before !== undefined && from === 0 ? [] : all.slice(from, from + (limit ?? 50));
      },
    };
  }

  /** A `track` request allowed, as the owner left it; returns the input it kept. */
  approved(botId: BotId, asked: string, changed: string | undefined): string {
    const input = JSON.stringify({
      ...JSON.parse(asked),
      ...(changed === undefined ? {} : JSON.parse(changed)),
    });
    this.create({ botId, ...(JSON.parse(input) as Omit<NewTracker, "botId">) });
    return input;
  }

  /** An approved `track` request: the routine that checks it, and the tracker. */
  create(asked: NewTracker): Tracker {
    return this.add(asked);
  }

  /** For tests and the preview: a tracker with its routine and a timeline. */
  add(asked: SeededTracker): Tracker {
    const routine: Routine = this.fake.routines.handlers()["routines.create"]({
      botId: asked.botId,
      name: asked.title,
      prompt: asked.check,
      schedule: asked.schedule,
      timezone: asked.timezone ?? "UTC",
    });
    const state = asked.state ?? "active";
    if (state !== "active") {
      this.fake.routines.handlers()["routines.setEnabled"]({
        routineId: routine.id,
        enabled: false,
      });
    }
    const tracker: Tracker = {
      id: this.fake.id("trk"),
      botId: asked.botId,
      routineId: routine.id,
      title: asked.title,
      kind: asked.kind,
      category: asked.category ?? null,
      status: asked.status ?? "",
      attention: asked.attention ?? false,
      state,
      nextCheckAt: state === "active" ? routine.nextRunAt : null,
      checkedAt: asked.checkedAt ?? null,
      changedAt: asked.changedAt ?? null,
      createdAt: this.fake.now,
      updatedAt: this.fake.now,
      archivedAt: null,
    };
    this.trackers.set(tracker.id, tracker);
    this.updates.set(tracker.id, []);
    for (const update of asked.updates ?? []) {
      this.write(tracker, update);
    }
    if (state === "done") {
      this.quietly(() =>
        this.fake.routines.handlers()["routines.archive"]({ routineId: routine.id }),
      );
    }
    return this.changed(tracker);
  }

  /**
   * A check of the tracker found something: the status changes, an entry
   * joins the timeline and the owner is told (`tracker.changed`).
   */
  report(trackerId: TrackerId, found: Report): Tracker {
    const tracker = this.tracker(trackerId);
    const attention = found.attention ?? false;
    const moved = tracker.status !== found.status;
    tracker.status = found.status;
    tracker.checkedAt = this.fake.now;
    tracker.changedAt = this.fake.now;
    tracker.attention = attention;
    this.write(tracker, {
      text: found.text ?? found.status,
      note: found.note ?? null,
      level: found.level ?? (attention ? "attention" : "change"),
    });
    const done = this.changed(tracker);
    if (moved && !attention) {
      // A change that needs no attention waits in the news (spec 49.5).
      this.fake.posts.fromTracker(done, found.note ?? null);
    }
    return done;
  }

  /**
   * The routine of a tracker changed (renamed, switched, archived): the
   * tracker reads its title and state from it, and says so, as the daemon does.
   */
  routineChanged(routine: Routine): void {
    const tracker = [...this.trackers.values()].find((each) => each.routineId === routine.id);
    if (!tracker || tracker.archivedAt !== null || this.own) {
      return;
    }
    tracker.title = routine.name;
    tracker.state = routine.archivedAt !== null ? "done" : routine.enabled ? "active" : "paused";
    tracker.nextCheckAt = tracker.state === "active" ? routine.nextRunAt : null;
    this.changed(tracker);
  }

  /** Changes the routine without `routineChanged` answering: the caller announces. */
  private quietly(change: () => void): void {
    this.own = true;
    try {
      change();
    } finally {
      this.own = false;
    }
  }

  /** Ends it, as the daemon does: a "done" entry, and the routine goes. */
  private end(tracker: Tracker, reason: string): void {
    tracker.state = "done";
    tracker.nextCheckAt = null;
    this.write(tracker, { text: reason, level: "done" });
    this.quietly(() =>
      this.fake.routines.handlers()["routines.archive"]({ routineId: tracker.routineId }),
    );
  }

  /** Pauses or takes up again, through the routine. A done one comes back. */
  private take(tracker: Tracker, state: TrackerState): void {
    if (tracker.state === "done") {
      if (state === "paused") {
        throw conflict("it is finished: take it up again first");
      }
      const open = [...this.trackers.values()].filter(
        (each) => each.botId === tracker.botId && each.archivedAt === null && each.state !== "done",
      ).length;
      if (open >= 20) {
        throw conflict("20 things are followed already; finish one first");
      }
    }
    const routine = this.fake.routines.routines.get(tracker.routineId);
    if (routine && routine.archivedAt !== null) {
      routine.archivedAt = null;
      this.fake.emit({ name: "routine.changed", params: routine });
    }
    this.quietly(() =>
      this.fake.routines.handlers()["routines.setEnabled"]({
        routineId: tracker.routineId,
        enabled: state === "active",
      }),
    );
    tracker.state = state;
    tracker.nextCheckAt = state === "active" ? this.fake.now + HOUR : null;
  }

  private write(tracker: Tracker, entry: NewUpdate): void {
    this.updates.get(tracker.id)?.push({
      id: this.fake.id("tru"),
      trackerId: tracker.id,
      at: entry.at ?? this.fake.now,
      text: entry.text,
      note: entry.note ?? null,
      level: entry.level ?? "info",
      runId: null,
    });
  }

  /** The tracker; one taken off the list is a conflict unless `live` is false. */
  private tracker(id: TrackerId, live = true): Tracker {
    const tracker = this.trackers.get(id);
    if (!tracker) {
      throw notFound(`tracker ${id}`);
    }
    if (live && tracker.archivedAt !== null) {
      throw conflict(`tracker ${id} is archived`);
    }
    return tracker;
  }

  private changed(tracker: Tracker): Tracker {
    // Always a new value, so a change is seen even within one millisecond.
    tracker.updatedAt = Math.max(this.fake.now, tracker.updatedAt + 1);
    const copy = { ...tracker };
    this.fake.emit({ name: "tracker.changed", params: copy });
    return copy;
  }
}

// The fake daemon's `trackers.*` methods (spec 49.4): trackers kept in
// memory. A tracker's routine does each check in the real daemon; here the
// state follows the routine's switch and nothing is checked.

import type { FakeBotloft, Handlers } from "./fake";
import { notFound } from "./fakeRules";
import type {
  BotId,
  Routine,
  Schedule,
  Tracker,
  TrackerId,
  TrackerKind,
  TrackerUpdate,
} from "./protocol.gen";

/** The main assistant's tool to follow something for the owner (spec 49.4). */
export const TRACK_TOOL = "mcp__botloft__track";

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

export class FakeTrackers {
  readonly trackers = new Map<TrackerId, Tracker>();
  readonly updates = new Map<TrackerId, TrackerUpdate[]>();

  constructor(private readonly fake: FakeBotloft) {}

  handlers(): Pick<Handlers, TrackerMethods> {
    return {
      "trackers.list": ({ botId }) =>
        [...this.trackers.values()].filter(
          (tracker) =>
            tracker.archivedAt === null && (botId === undefined || tracker.botId === botId),
        ),
      "trackers.setState": ({ trackerId, state }) => {
        const tracker = this.tracker(trackerId);
        tracker.state = state;
        if (state !== "done") {
          this.fake.routines.handlers()["routines.setEnabled"]({
            routineId: tracker.routineId,
            enabled: state === "active",
          });
        }
        tracker.nextCheckAt = state === "active" ? this.fake.now + 60 * 60_000 : null;
        return this.changed(tracker);
      },
      "trackers.seen": ({ trackerId }) => {
        const tracker = this.tracker(trackerId);
        tracker.attention = false;
        return this.changed(tracker);
      },
      "trackers.archive": ({ trackerId }) => {
        const tracker = this.tracker(trackerId);
        tracker.archivedAt = this.fake.now;
        return this.changed(tracker);
      },
      "trackers.updates": ({ trackerId, before, limit }) => {
        // Kept in the order written; the newest comes first.
        const all = [...(this.updates.get(this.tracker(trackerId).id) ?? [])].reverse();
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
    const routine: Routine = this.fake.routines.handlers()["routines.create"]({
      botId: asked.botId,
      name: asked.title,
      prompt: asked.check,
      schedule: asked.schedule,
      timezone: asked.timezone ?? "UTC",
    });
    const tracker: Tracker = {
      id: this.fake.id("trk"),
      botId: asked.botId,
      routineId: routine.id,
      title: asked.title,
      kind: asked.kind,
      category: asked.category ?? null,
      status: "",
      attention: false,
      state: "active",
      nextCheckAt: routine.nextRunAt,
      checkedAt: null,
      changedAt: null,
      createdAt: this.fake.now,
      updatedAt: this.fake.now,
      archivedAt: null,
    };
    this.trackers.set(tracker.id, tracker);
    return this.changed(tracker);
  }

  private tracker(id: TrackerId): Tracker {
    const tracker = this.trackers.get(id);
    if (!tracker) {
      throw notFound(`tracker ${id}`);
    }
    return tracker;
  }

  private changed(tracker: Tracker): Tracker {
    tracker.updatedAt = this.fake.now;
    this.fake.emit({ name: "tracker.changed", params: tracker });
    return tracker;
  }
}

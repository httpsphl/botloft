import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { NewUpdate, SeededTracker } from "../../lib/fakeTrackers";
import type { TrackerUpdate } from "../../lib/protocol.gen";
import { createAppStore } from "../../store/app";
import { DaemonProvider } from "../../store/context";
import { syncStore } from "../../store/sync";
import { trackerActions } from "./actions";
import {
  listedRoutinesOf,
  openTrackerCount,
  sortTrackers,
  trackerRoutineIds,
  trackersOf,
} from "./selectors";
import { TIMELINE_PAGE, useTimeline, withNewest, withOlder } from "./useTimeline";

afterEach(cleanup);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Home");
  const bot = fake.addBot(crew.id, "Nina");
  const base = (title: string, more: Partial<SeededTracker> = {}): SeededTracker => ({
    botId: bot.id,
    title,
    kind: "watch",
    check: `Check ${title}`,
    schedule: { kind: "interval", minutes: 60 },
    ...more,
  });
  return { fake, bot, base };
}

async function synced(fake: FakeBotloft) {
  const store = createAppStore(fake);
  syncStore(store, fake);
  await settle();
  return store;
}

describe("trackers in the store", () => {
  test("loads them, then applies insert, replace and archive", async () => {
    const { fake, bot, base } = setup();
    fake.trackers.add(base("Parcel"));
    const store = await synced(fake);
    expect(Object.values(store.getState().trackers).map((t) => t.title)).toEqual(["Parcel"]);

    const second = fake.trackers.add(base("Price"));
    expect(Object.keys(store.getState().trackers)).toHaveLength(2);

    fake.now += 1000;
    fake.trackers.report(second.id, { status: "Dropped" });
    expect(store.getState().trackers[second.id]).toMatchObject({
      status: "Dropped",
      attention: false,
    });

    await fake.call("trackers.archive", { trackerId: second.id });
    expect(store.getState().trackers[second.id]).toBeUndefined();
    expect(Object.keys(store.getState().trackers)).toHaveLength(1);
    expect(trackersOf(store.getState(), bot.id)).toHaveLength(1);
  });
});

describe("selectors", () => {
  test("sorts attention first, then active, paused and done, newest change first", async () => {
    const { fake, bot, base } = setup();
    const now = fake.now;
    fake.trackers.add(base("done", { state: "done", changedAt: now - 1 }));
    fake.trackers.add(base("paused", { state: "paused", changedAt: now - 5 }));
    fake.trackers.add(base("active old", { changedAt: now - 100 }));
    fake.trackers.add(base("active new", { changedAt: now - 10 }));
    fake.trackers.add(base("never checked"));
    fake.trackers.add(base("attention", { attention: true, changedAt: now - 1000 }));
    const store = await synced(fake);
    const titles = trackersOf(store.getState(), bot.id).map((t) => t.title);
    expect(titles).toEqual([
      "attention",
      "never checked",
      "active new",
      "active old",
      "paused",
      "done",
    ]);
    expect(sortTrackers([])).toEqual([]);
    expect(openTrackerCount(store.getState(), bot.id)).toBe(5);
  });

  test("the routines behind trackers are left out of the agent's list", async () => {
    const { fake, bot, base } = setup();
    const tracker = fake.trackers.add(base("Parcel"));
    await fake.call("routines.create", {
      botId: bot.id,
      name: "Morning summary",
      prompt: "Summarize",
      schedule: { kind: "manual" },
      timezone: "UTC",
    });
    const store = await synced(fake);
    const state = store.getState();
    expect(Object.keys(state.routines)).toHaveLength(2);
    expect(trackerRoutineIds(state)).toEqual(new Set([tracker.routineId]));
    expect(listedRoutinesOf(state, bot.id).map((r) => r.name)).toEqual(["Morning summary"]);
  });
});

describe("the fake and the actions", () => {
  test("ending writes a done entry and takes the routine off; taking up brings both back", async () => {
    const { fake, base } = setup();
    const actions = trackerActions(fake);
    const tracker = fake.trackers.add(base("Goal", { kind: "goal" }));
    const done = await actions.setState(tracker.id, "done");
    expect(done.state).toBe("done");
    expect((await fake.call("trackers.updates", { trackerId: tracker.id }))[0]?.level).toBe("done");
    expect(fake.routines.routines.get(tracker.routineId)?.archivedAt).not.toBeNull();

    const back = await actions.setState(tracker.id, "active");
    expect(back.state).toBe("active");
    expect(fake.routines.routines.get(tracker.routineId)?.archivedAt).toBeNull();
  });

  test("an archived one cannot be taken up again", async () => {
    const { fake, base } = setup();
    const tracker = fake.trackers.add(base("Parcel"));
    await trackerActions(fake).archive(tracker.id);
    await expect(trackerActions(fake).setState(tracker.id, "active")).rejects.toMatchObject({
      code: expect.anything(),
    });
  });
});

function timelineOf(fake: FakeBotloft, count: number): NewUpdate[] {
  return Array.from({ length: count }, (_, i) => ({ text: `entry ${i + 1}`, at: fake.now + i }));
}

describe("a tracker's timeline", () => {
  const wrapper =
    (fake: FakeBotloft) =>
    ({ children }: { children: ReactNode }) => (
      <DaemonProvider api={fake}>{children}</DaemonProvider>
    );

  test("pages by the last id and never repeats an entry", async () => {
    const { fake, base } = setup();
    const tracker = fake.trackers.add(base("Price", { updates: timelineOf(fake, 45) }));
    const { result } = renderHook(() => useTimeline(tracker), { wrapper: wrapper(fake) });
    await waitFor(() => expect(result.current.entries).toHaveLength(TIMELINE_PAGE));
    expect(result.current.entries[0]?.text).toBe("entry 45");
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.more());
    expect(result.current.entries).toHaveLength(40);
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.more());
    expect(result.current.entries).toHaveLength(45);
    expect(result.current.hasMore).toBe(false);
    expect(new Set(result.current.entries.map((e) => e.id)).size).toBe(45);
    expect(result.current.entries.at(-1)?.text).toBe("entry 1");
  });

  test("a change reloads the first page and keeps the older pages", async () => {
    const { fake, base } = setup();
    const tracker = fake.trackers.add(base("Price", { updates: timelineOf(fake, 25) }));
    const { result, rerender } = renderHook(({ t }) => useTimeline(t), {
      wrapper: wrapper(fake),
      initialProps: { t: tracker },
    });
    await waitFor(() => expect(result.current.entries).toHaveLength(TIMELINE_PAGE));
    await act(() => result.current.more());
    expect(result.current.entries).toHaveLength(25);

    fake.now += 1000;
    const changed = fake.trackers.report(tracker.id, { status: "Dropped", text: "It dropped" });
    rerender({ t: changed });
    await waitFor(() => expect(result.current.entries).toHaveLength(26));
    expect(result.current.entries[0]?.text).toBe("It dropped");
    expect(new Set(result.current.entries.map((e) => e.id)).size).toBe(26);
    expect(result.current.hasMore).toBe(false);
  });

  test("a full page with nothing older offers no more, also after a change", async () => {
    const { fake, base } = setup();
    const tracker = fake.trackers.add(base("Price", { updates: timelineOf(fake, TIMELINE_PAGE) }));
    const { result, rerender } = renderHook(({ t }) => useTimeline(t), {
      wrapper: wrapper(fake),
      initialProps: { t: tracker },
    });
    await waitFor(() => expect(result.current.entries).toHaveLength(TIMELINE_PAGE));
    expect(result.current.hasMore).toBe(false);

    fake.now += 1000;
    const changed = fake.trackers.report(tracker.id, { status: "Dropped", text: "It dropped" });
    rerender({ t: changed });
    await waitFor(() => expect(result.current.entries).toHaveLength(TIMELINE_PAGE + 1));
    expect(result.current.hasMore).toBe(false);
  });

  test("the order that came is kept, and nothing is held twice", () => {
    const entry = (id: string, at: number): TrackerUpdate => ({
      id,
      trackerId: "trk_1",
      at,
      text: id,
      note: null,
      level: "info",
      runId: null,
    });
    // Written in the same millisecond: by id they would sort the other way.
    const page = [entry("tku_a", 5), entry("tku_z", 5), entry("tku_m", 4)];
    const first = withNewest({ entries: [], hasMore: false }, page);
    expect(first.entries.map((each) => each.id)).toEqual(["tku_a", "tku_z", "tku_m"]);
    expect(first.hasMore).toBe(false);

    const again = withNewest(first, [entry("tku_new", 9), ...page]);
    expect(again.entries.map((each) => each.id)).toEqual(["tku_new", "tku_a", "tku_z", "tku_m"]);

    const older = withOlder(again, [entry("tku_m", 4), entry("tku_b", 3)]);
    expect(older.entries.map((each) => each.id).slice(-2)).toEqual(["tku_m", "tku_b"]);
    expect(older.hasMore).toBe(false);

    // More new entries than a page holds: no hole between new and held.
    const many = Array.from({ length: TIMELINE_PAGE + 1 }, (_, index) =>
      entry(`tku_n${String(index).padStart(2, "0")}`, 100 - index),
    );
    const far = withNewest(older, many);
    expect(far.entries).toHaveLength(TIMELINE_PAGE);
    expect(far.entries.some((each) => each.id === "tku_a")).toBe(false);
    expect(far.hasMore).toBe(true);
  });
});

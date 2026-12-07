import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { listedRoutinesOf } from "../trackers/selectors";
import { newsActions } from "./actions";
import { settle, setup, sharing, synced, titles } from "./newsSetup";
import { feedOf, hiddenNewsRoutine, unreadOf, useFeed, usePosts } from "./selectors";

afterEach(cleanup);

describe("the feed", () => {
  test("is read for the main assistant at connect, and again when the main one changes", async () => {
    const { fake, ana, leo } = await setup();
    const routine = await fake.call("routines.create", {
      botId: ana.id,
      name: "News",
      prompt: "x",
      schedule: { kind: "manual" },
      timezone: "UTC",
    });
    fake.posts.seedFeed(ana.id, routine.id);
    const store = await synced(fake);
    expect(store.getState().feeds[ana.id]).toBe(routine.id);
    expect(store.getState().feeds[leo.id]).toBeUndefined();

    await fake.call("assistants.setMain", { botId: leo.id });
    await settle();
    expect(store.getState().feeds[leo.id]).toBeNull();
    // Read from the store the app holds: Leo has none, and that is known now.
    const { result } = renderHook(() => ({ leo: useFeed(leo.id), ana: useFeed(ana.id) }), {
      wrapper: sharing(fake, store),
    });
    await waitFor(() => expect(result.current.leo).toEqual({ routine: null, known: true }));
    // Ana's stays hers, switched off.
    expect(result.current.ana.known).toBe(true);
    expect(result.current.ana.routine).toMatchObject({ id: routine.id, enabled: false });
  });

  test("startFeed sets it, and the routine leaves the Routines list only while main", async () => {
    const { fake, ana, leo } = await setup();
    const store = await synced(fake);
    const actions = newsActions(fake, store);
    const other = await fake.call("routines.create", {
      botId: ana.id,
      name: "Other",
      prompt: "x",
      schedule: { kind: "manual" },
      timezone: "UTC",
    });
    const feed = await actions.startFeed({
      botId: ana.id,
      name: "News",
      prompt: "Hello",
      time: "07:30",
    });
    await settle();
    expect(fake.calls.find((c) => c.method === "posts.startFeed")?.params).toMatchObject({
      botId: ana.id,
      name: "News",
      prompt: "Hello",
      schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "07:30" },
    });
    const state = () => store.getState();
    expect(state().feeds[ana.id]).toBe(feed.routineId);
    expect(feedOf(state(), ana.id)?.name).toBe("News");
    expect(hiddenNewsRoutine(state(), ana.id)).toBe(feed.routineId);
    expect(listedRoutinesOf(state(), ana.id).map((r) => r.id)).toEqual([other.id]);

    await expect(
      actions.startFeed({ botId: ana.id, name: "News", prompt: "Again", time: "08:00" }),
    ).rejects.toThrow();

    await fake.call("assistants.setMain", { botId: leo.id });
    expect(hiddenNewsRoutine(state(), ana.id)).toBeNull();
    expect(listedRoutinesOf(state(), ana.id).map((r) => r.name)).toEqual(["Other", "News"]);
  });
});

describe("the actions", () => {
  test("like, unlike, dismiss and read", async () => {
    const { fake, ana, item } = await setup();
    const one = fake.posts.add(item("One"));
    fake.posts.add(item("Two"));
    const store = await synced(fake);
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const actions = newsActions(fake, store);

    expect((await actions.like(one.id)).liked).toBe(true);
    expect(result.current.items.find((post) => post.id === one.id)?.liked).toBe(true);
    expect((await actions.unlike(one.id)).liked).toBe(false);

    expect(await actions.read(ana.id)).toBe(2);
    expect(unreadOf(store.getState(), ana.id)).toHaveLength(0);
    expect(await actions.read(ana.id)).toBe(0);

    await actions.dismiss(one.id);
    expect(titles(result.current.items)).toEqual(["Two"]);
  });
});

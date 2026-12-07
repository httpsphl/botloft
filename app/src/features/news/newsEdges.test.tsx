import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { Post, Schedule } from "../../lib/protocol.gen";
import type { AppState } from "../../store/app";
import {
  forgotten,
  type HeldPosts,
  NO_POSTS,
  needsFirstPage,
  readingFirst,
  readingOlder,
  withOlderPage,
  withPost,
} from "../../store/posts";
import { settle, setup, sharing, synced, titles } from "./newsSetup";
import { feedKnown, hasNews, usePosts } from "./selectors";

afterEach(cleanup);

const post = (id: string, createdAt: number, updatedAt = createdAt) =>
  ({ id, botId: "bot_a", createdAt, updatedAt, dismissedAt: null }) as Post;
const ids = (held: HeldPosts | undefined) => held?.items.map((each) => each.id);
const stateWith = (held: HeldPosts) =>
  ({ posts: { bot_a: held }, mainAssistantId: null, bots: {} }) as unknown as AppState;
const heldAfter = (held: HeldPosts, changed: Post) =>
  withPost(stateWith(held), changed)?.posts?.bot_a;

/** Every item shown was taken off the list, and older ones are left. */
const emptied: HeldPosts = { ...NO_POSTS, loaded: true, hasMore: true };

describe("a list emptied with older ones left", () => {
  test("still says so while it is read again and after the read fails", () => {
    const reading = readingFirst(emptied);
    expect(reading).toMatchObject({ hasMore: true, loading: true });
    expect(hasNews(stateWith(reading), "bot_a")).toBe(true);
    const failed = { ...reading, loading: false, error: "down", gone: null };
    expect(hasNews(stateWith(failed), "bot_a")).toBe(true);
  });

  test("takes a notification only while its first page is being read", () => {
    // Nowhere to put it: the next read of the first page brings it.
    expect(heldAfter(emptied, post("n", 9))).toBeUndefined();
    expect(heldAfter({ ...emptied, error: "down" }, post("n", 9))).toBeUndefined();
    expect(ids(heldAfter(readingFirst(emptied), post("n", 9)))).toEqual(["n"]);
  });
});

describe("an older page against what came meanwhile", () => {
  test("an item taken off the list while it was read does not come back with it", () => {
    const held = { ...emptied, items: [post("c", 3), post("b", 2)] };
    let reading = readingOlder(held);
    reading = heldAfter(reading, { ...post("a", 1, 8), dismissedAt: 8 }) ?? reading;
    expect(reading.gone).toEqual({ a: 8 });
    const landed = withOlderPage(reading, [post("a", 1, 6), post("z", 0)]);
    expect(ids(landed)).toEqual(["c", "b", "z"]);
    expect(landed.gone).toBeNull();
  });
});

describe("after a reconnection", () => {
  test("only the agents that had news keep a place, to be read again", () => {
    const kept = forgotten({
      had: { ...NO_POSTS, loaded: true, items: [post("a", 1)] },
      older: emptied,
      none: { ...NO_POSTS, loaded: true },
    });
    expect(kept).toEqual({
      had: { ...NO_POSTS, hasMore: true },
      older: { ...NO_POSTS, hasMore: true },
    });
    expect(needsFirstPage(kept.had)).toBe(true);
    expect(needsFirstPage(undefined)).toBe(true);
    expect(needsFirstPage({ ...NO_POSTS, loaded: true })).toBe(false);
    expect(needsFirstPage({ ...NO_POSTS, loading: true })).toBe(false);
    expect(needsFirstPage({ ...NO_POSTS, error: "down" })).toBe(false);
  });

  test("a former main assistant keeps its tab while its news are read again", async () => {
    const { fake, leo, item } = await setup();
    fake.posts.add({ ...item("Kept"), botId: leo.id });
    const store = await synced(fake);
    const { result } = renderHook(() => usePosts(leo.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const before = fake.calls.filter((call) => call.method === "posts.list").length;

    act(() => store.setState((state) => ({ posts: forgotten(state.posts) })));
    // Nothing is held for a moment, and the tab is still there.
    expect(hasNews(store.getState(), leo.id)).toBe(true);
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(titles(result.current.items)).toEqual(["Kept"]);
    const after = fake.calls.filter((call) => call.method === "posts.list").length;
    expect(after).toBe(before + 1);
  });
});

describe("the news routine, archived from another screen", () => {
  test("is the agent's news routine no more: the app knows it has none", async () => {
    const { fake, ana } = await setup();
    const schedule: Schedule = { kind: "weekly", days: [1], time: "08:00" };
    const asked = { botId: ana.id, name: "News", prompt: "Find news", schedule, timezone: "UTC" };
    const feed = await fake.call("posts.startFeed", asked);
    const store = await synced(fake);
    expect(store.getState().feeds[ana.id]).toBe(feed.routineId);

    await fake.call("routines.archive", { routineId: feed.routineId as string });
    await settle();
    expect(store.getState().feeds[ana.id]).toBeNull();
    expect(feedKnown(store.getState(), ana.id)).toBe(true);
    expect(store.getState().routines[feed.routineId as string]).toBeUndefined();
  });
});

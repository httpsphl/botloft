import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { Post } from "../../lib/protocol.gen";
import { NO_POSTS, placed, withFirstPage } from "../../store/posts";
import { many, setup, sharing, synced, titles, wrapper } from "./newsSetup";
import { hasNews, unreadOf, useHasNews, usePosts, useUnreadCount } from "./selectors";

afterEach(cleanup);

describe("the first page and older ones", () => {
  test("reads 31, shows 30, and pages by the last id without a hole or a repeat", async () => {
    const { fake, ana, item } = await setup();
    many(fake, item, 65);
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: wrapper(fake) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(fake.calls.filter((c) => c.method === "posts.list").map((c) => c.params)).toEqual([
      { botId: ana.id, limit: 31 },
    ]);
    expect(result.current.items).toHaveLength(30);
    expect(result.current.items[0]?.title).toBe("item 65");
    expect(result.current.hasMore).toBe(true);

    await act(() => result.current.more());
    expect(result.current.items).toHaveLength(60);
    expect(result.current.hasMore).toBe(true);
    await act(() => result.current.more());
    expect(result.current.items).toHaveLength(65);
    expect(result.current.hasMore).toBe(false);
    expect(new Set(result.current.items.map((post) => post.id)).size).toBe(65);
    expect(result.current.items[64]?.title).toBe("item 1");
  });

  test("a second reader does not ask again, and a reset store reads it once more", async () => {
    const { fake, ana, item } = await setup();
    fake.posts.add(item("One"));
    const store = await synced(fake);
    const lists = () => fake.calls.filter((c) => c.method === "posts.list");
    // The pane, the tab's number and the tab itself, in one render.
    const { result } = renderHook(
      () => ({
        posts: usePosts(ana.id),
        unread: useUnreadCount(ana.id),
        tab: useHasNews(ana.id),
      }),
      { wrapper: sharing(fake, store) },
    );
    await waitFor(() => expect(result.current.posts.loaded).toBe(true));
    expect(lists()).toHaveLength(1);
    expect(result.current.unread).toBe(1);

    // As on a reconnection: nothing held, so the first page is read again, once.
    act(() => store.setState({ posts: {} }));
    await waitFor(() => expect(result.current.posts.loaded).toBe(true));
    expect(lists()).toHaveLength(2);
    expect(titles(result.current.posts.items)).toEqual(["One"]);
  });

  test("a failed first page is told, and more() tries it again", async () => {
    const { fake, ana, item } = await setup();
    fake.posts.add(item("One"));
    let fails = true;
    const call = fake.call.bind(fake);
    fake.call = ((method: string, ...params: unknown[]) =>
      method === "posts.list" && fails
        ? Promise.reject(new Error("no way"))
        : (call as (...args: unknown[]) => unknown)(method, ...params)) as typeof fake.call;
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: wrapper(fake) });
    await waitFor(() => expect(result.current.error).toBe("no way"));
    expect(result.current.loaded).toBe(false);
    fails = false;
    await act(() => result.current.more());
    expect(result.current.error).toBeNull();
    expect(titles(result.current.items)).toEqual(["One"]);
  });
});

describe("post.changed", () => {
  test("a new item goes first, a changed one is replaced, a rewritten one moves, a dismissed one leaves", async () => {
    const { fake, ana, item } = await setup();
    const store = await synced(fake);
    const held = () => store.getState().posts[ana.id]?.items ?? [];
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(held()).toEqual([]);

    fake.now += 1000;
    const old = fake.posts.add(item("Old"));
    fake.now += 1000;
    fake.posts.add(item("Newer"));
    expect(titles(held())).toEqual(["Newer", "Old"]);

    await fake.call("posts.act", { postId: old.id, action: "like" });
    expect(held().find((post) => post.id === old.id)?.liked).toBe(true);
    expect(titles(held())).toEqual(["Newer", "Old"]);

    const tracker = fake.trackers.add({
      botId: ana.id,
      title: "Parcel",
      kind: "watch",
      check: "Look",
      schedule: { kind: "interval", minutes: 60 },
      status: "On the way",
    });
    fake.now += 1000;
    fake.posts.fromTracker(tracker, null);
    expect(titles(held())).toEqual(["Parcel", "Newer", "Old"]);
    const id = held()[0]?.id;

    // Rewritten in place while unread: same id, a new time, so it goes first again.
    fake.now += 1000;
    fake.posts.add(item("Latest"));
    fake.now += 1000;
    fake.trackers.report(tracker.id, { status: "Delivered" });
    fake.posts.fromTracker({ ...tracker, status: "Delivered" }, null);
    expect(titles(held())).toEqual(["Parcel", "Latest", "Newer", "Old"]);
    expect(held()[0]).toMatchObject({ id, text: "Delivered" });
    expect(held().filter((post) => post.id === id)).toHaveLength(1);

    await fake.call("posts.act", { postId: old.id, action: "dismiss" });
    expect(titles(held())).toEqual(["Parcel", "Latest", "Newer"]);
    expect(store.getState().posts[ana.id]?.items).toHaveLength(3);
  });

  test("an agent whose news was never read ignores it, then finds it in the first page", async () => {
    const { fake, ana, item } = await setup();
    const store = await synced(fake);
    fake.posts.add(item("Early"));
    expect(store.getState().posts[ana.id]).toBeUndefined();
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(titles(result.current.items)).toEqual(["Early"]);
  });

  test("deleted agents leave with their news and feed", async () => {
    const { fake, ana, item } = await setup();
    fake.posts.add(item("One"));
    const store = await synced(fake);
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    store.setState({ feeds: { [ana.id]: null } });
    store.getState().dropBot(ana.id);
    expect(store.getState().posts[ana.id]).toBeUndefined();
    expect(store.getState().feeds[ana.id]).toBeUndefined();
  });
});

describe("pure parts", () => {
  test("placed keeps a held item where it is and puts a newer one before its equals", () => {
    const post = (id: string, createdAt: number) => ({ id, createdAt }) as Post;
    const held = [post("c", 3), post("b", 2), post("a", 2)];
    expect(placed(held, { ...post("b", 2), title: "x" } as Post).map((p) => p.id)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(placed(held, post("d", 2)).map((p) => p.id)).toEqual(["c", "d", "b", "a"]);
    expect(placed(held, post("a", 5)).map((p) => p.id)).toEqual(["a", "c", "b"]);
  });

  test("the first page keeps what came by notification meanwhile", () => {
    const post = (id: string, createdAt: number) => ({ id, createdAt }) as Post;
    const during = { ...NO_POSTS, items: [post("new", 9)], loading: true };
    const held = withFirstPage(during, [post("b", 2), post("a", 1)]);
    expect(held.items.map((p) => p.id)).toEqual(["new", "b", "a"]);
    expect(held).toMatchObject({ loaded: true, hasMore: false });
  });
});

describe("the tab's questions", () => {
  test("the main assistant has news, a former one only with items, others never", async () => {
    const { fake, ana, leo, item } = await setup();
    fake.posts.add(item("One"));
    fake.posts.add(item("Two", { read: true }));
    const store = await synced(fake);
    const readers = renderHook(
      () => {
        usePosts(ana.id);
        usePosts(leo.id);
      },
      { wrapper: sharing(fake, store) },
    );
    await waitFor(() => expect(store.getState().posts[ana.id]?.loaded).toBe(true));
    await waitFor(() => expect(store.getState().posts[leo.id]?.loaded).toBe(true));
    readers.unmount();
    const state = () => store.getState();
    expect(hasNews(state(), ana.id)).toBe(true);
    expect(unreadOf(state(), ana.id)).toHaveLength(1);
    expect(hasNews(state(), leo.id)).toBe(false);

    // Leo becomes the main one: Ana keeps the tab, she still has items.
    await fake.call("assistants.setMain", { botId: leo.id });
    expect(hasNews(state(), leo.id)).toBe(true);
    expect(hasNews(state(), ana.id)).toBe(true);

    await fake.call("posts.act", {
      postId: state().posts[ana.id]?.items[0]?.id ?? "",
      action: "dismiss",
    });
    await fake.call("posts.act", {
      postId: state().posts[ana.id]?.items[0]?.id ?? "",
      action: "dismiss",
    });
    expect(hasNews(state(), ana.id)).toBe(false);
  });
});

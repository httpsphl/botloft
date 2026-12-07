import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { Post } from "../../lib/protocol.gen";
import type { AppState } from "../../store/app";
import { type HeldPosts, NO_POSTS, readingFirst, withFirstPage, withPost } from "../../store/posts";
import { many, setup, sharing, synced, titles } from "./newsSetup";
import { hasNews, usePosts } from "./selectors";

afterEach(cleanup);

const post = (id: string, createdAt: number, updatedAt = createdAt) =>
  ({ id, botId: "bot_a", createdAt, updatedAt, dismissedAt: null }) as Post;
const ids = (held: HeldPosts | undefined) => held?.items.map((each) => each.id);
const stateWith = (held: HeldPosts) => ({ posts: { bot_a: held } }) as unknown as AppState;
const heldAfter = (held: HeldPosts, changed: Post) =>
  withPost(stateWith(held), changed)?.posts?.bot_a;

describe("a post.changed for an item not held", () => {
  const held: HeldPosts = {
    ...NO_POSTS,
    loaded: true,
    hasMore: true,
    items: [post("c", 3), post("b", 2)],
  };

  test("is left to its page when no newer than the last held, an equal time counting as older", () => {
    expect(heldAfter(held, post("a", 1))).toBeUndefined();
    expect(heldAfter(held, post("a", 2))).toBeUndefined();
  });

  test("goes in at its place when newer, and held ones are still replaced", () => {
    expect(ids(heldAfter(held, post("d", 5)))).toEqual(["d", "c", "b"]);
    expect(ids(heldAfter(held, post("x", 2.5)))).toEqual(["c", "x", "b"]);
    expect(ids(heldAfter(held, post("b", 9)))).toEqual(["b", "c"]);
  });

  test("with nothing older left, an older one is still added in order", () => {
    expect(ids(heldAfter({ ...held, hasMore: false }, post("a", 1)))).toEqual(["c", "b", "a"]);
  });
});

describe("the first page against what came meanwhile", () => {
  test("the newer copy of an item wins, the held one on a tie", () => {
    const during = readingFirst({ ...NO_POSTS, items: [post("x", 5, 9), post("y", 4, 4)] });
    const page = [post("x", 5, 7), post("y", 4, 6), post("z", 1)];
    const held = withFirstPage(during, page);
    expect(held.items.map((each) => each.updatedAt)).toEqual([9, 6, 1]);
    const tie = withFirstPage(
      readingFirst({ ...NO_POSTS, items: [{ ...post("x", 5, 7), title: "mine" }] }),
      [{ ...post("x", 5, 7), title: "page" }],
    );
    expect(tie.items[0]?.title).toBe("mine");
  });

  test("an item taken off the list while the page was read does not come back with it", () => {
    let held = readingFirst(NO_POSTS);
    held = heldAfter(held, { ...post("x", 5, 8), dismissedAt: 8 }) ?? held;
    expect(held.gone).toEqual({ x: 8 });
    const landed = withFirstPage(held, [post("x", 5, 6), post("y", 4)]);
    expect(ids(landed)).toEqual(["y"]);
    // Kept only while the page is read.
    expect(landed.gone).toBeNull();
    expect(heldAfter(landed, { ...post("y", 4, 9), dismissedAt: 9 })?.gone).toBeNull();
  });

  test("a dismissal that arrives during the read, end to end", async () => {
    const { fake, ana, item } = await setup();
    const one = fake.posts.add(item("One"));
    fake.posts.add(item("Two"));
    const store = await synced(fake);
    const real = fake.call.bind(fake);
    fake.call = (async (method: string, ...params: unknown[]) => {
      const answer = await (real as (...all: unknown[]) => Promise<unknown>)(method, ...params);
      if (method === "posts.list") {
        // The daemon read the page, then the owner took One off elsewhere.
        await real("posts.act", { postId: one.id, action: "dismiss" });
      }
      return answer;
    }) as typeof fake.call;
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(titles(result.current.items)).toEqual(["Two"]);
  });
});

describe("more unread items than a page", () => {
  test("posts.read and a like elsewhere leave the older ones to Show older: 40, in order, none twice", async () => {
    const { fake, ana, item } = await setup();
    many(fake, item, 40);
    const store = await synced(fake);
    const { result } = renderHook(() => usePosts(ana.id), { wrapper: sharing(fake, store) });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items).toHaveLength(30);

    // The daemon announces every unread item, held or not.
    await act(() => fake.call("posts.read", { botId: ana.id }));
    expect(result.current.items).toHaveLength(30);
    expect(result.current.items.at(-1)?.title).toBe("item 11");
    const idOf = (title: string) => fake.posts.posts.find((each) => each.title === title)?.id ?? "";
    await act(() => fake.call("posts.act", { postId: idOf("item 35"), action: "like" }));
    await act(() => fake.call("posts.act", { postId: idOf("item 5"), action: "like" }));
    expect(result.current.items).toHaveLength(30);
    expect(result.current.items.find((each) => each.title === "item 35")?.liked).toBe(true);

    await act(() => result.current.more());
    expect(titles(result.current.items)).toEqual(
      Array.from({ length: 40 }, (_, i) => `item ${40 - i}`),
    );
    expect(result.current.items.every((each) => each.readAt !== null)).toBe(true);
    expect(result.current.items.find((each) => each.title === "item 5")?.liked).toBe(true);
  });
});

describe("the tab with older items left", () => {
  test("stays for a former main assistant while older ones are left, though none is shown", () => {
    const state = {
      posts: { bot_a: { ...NO_POSTS, loaded: true, hasMore: true } },
      mainAssistantId: null,
      bots: {},
    } as unknown as AppState;
    expect(hasNews(state, "bot_a")).toBe(true);
    expect(hasNews({ ...state, posts: { bot_a: { ...NO_POSTS, loaded: true } } }, "bot_a")).toBe(
      false,
    );
  });
});

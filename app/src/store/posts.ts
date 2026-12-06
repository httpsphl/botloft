// The news items the app holds (spec 49.5), per agent: the first page is
// read when the agent's page opens (`features/news/useLoad.ts`), then every
// `post.changed` keeps what is held current. Plain functions over the state,
// like `trackers.ts`.

import type { BotId, Post, PostId, RoutineId } from "../lib/protocol.gen";
import type { AppState } from "./app";

/** How many items a page shows: the daemon's default (spec 49.5). */
export const POSTS_PAGE = 30;

/** One more than is shown, to know whether anything older is left. */
export const POSTS_ASKED = POSTS_PAGE + 1;

/** What the app holds of one agent's news. */
export interface HeldPosts {
  /** Newest first, none twice, none taken off the list. */
  items: Post[];
  /** True while something older than the last item is left to read. */
  hasMore: boolean;
  /** True once the first page was read. */
  loaded: boolean;
  /** True while a page is being read. */
  loading: boolean;
  error: string | null;
  /**
   * Only while a page is being read: the items taken off the list
   * meanwhile (id -> their `updatedAt`), so the page does not bring them back.
   */
  gone: Record<PostId, number> | null;
}

export const NO_POSTS: HeldPosts = {
  items: [],
  hasMore: false,
  loaded: false,
  loading: false,
  error: null,
  gone: null,
};

/**
 * A first page starts being read: dismissals are kept, and with nothing
 * held anything that comes goes in (`withPost`): the page settles it.
 * `hasMore` stays as it was, so the tab of an agent whose list emptied
 * with older ones left does not go away while they are read.
 */
export function readingFirst(held: HeldPosts): HeldPosts {
  return { ...held, loading: true, error: null, gone: held.gone ?? {} };
}

/** An older page starts being read: dismissals are kept for it too. */
export function readingOlder(held: HeldPosts): HeldPosts {
  return { ...held, loading: true, gone: held.gone ?? {} };
}

/** Whether the first page of this agent still has to be asked for. */
export function needsFirstPage(held: HeldPosts | undefined): boolean {
  return !held || (!held.loaded && !held.loading && held.error === null);
}

/**
 * After a reconnection what was held may be old: it is dropped. An agent
 * that had news keeps a place that says there is something to read, so
 * its tab stays while its first page is read again.
 */
export function forgotten(posts: Record<BotId, HeldPosts>): Record<BotId, HeldPosts> {
  const had = Object.entries(posts).filter(([, held]) => held.items.length > 0 || held.hasMore);
  return Object.fromEntries(had.map(([id]) => [id, { ...NO_POSTS, hasMore: true }]));
}

/** Newest first; items of one millisecond stay in the order they came. */
function newestFirst(items: Post[]): Post[] {
  return [...items].sort((a, b) => b.createdAt - a.createdAt);
}

/** `post` in its place: where it was if its time held, else where its time puts it. */
export function placed(items: Post[], post: Post): Post[] {
  const at = items.findIndex((item) => item.id === post.id);
  if (at >= 0 && items[at]?.createdAt === post.createdAt) {
    return items.map((item, index) => (index === at ? post : item));
  }
  const rest = items.filter((item) => item.id !== post.id);
  // A new item goes before those of the same millisecond: it is the latest.
  const first = rest.findIndex((item) => item.createdAt <= post.createdAt);
  const into = first < 0 ? rest.length : first;
  return [...rest.slice(0, into), post, ...rest.slice(into)];
}

/**
 * The first page, read now: it goes first, and what came by notification
 * while it was being read stays with it.
 */
export function withFirstPage(held: HeldPosts, page: Post[]): HeldPosts {
  const asked = page.slice(0, POSTS_PAGE);
  const hasMore = page.length > POSTS_PAGE;
  const gone = held.gone ?? {};
  const byId = new Map(held.items.map((post) => [post.id, post]));
  const shown = asked
    // Taken off the list after the daemon read the page.
    .filter((post) => !((gone[post.id] ?? Number.NEGATIVE_INFINITY) >= post.updatedAt))
    // The newer copy wins; the one held, when they are as new.
    .map((post) => {
      const mine = byId.get(post.id);
      return mine && mine.updatedAt >= post.updatedAt ? mine : post;
    });
  const ids = new Set(asked.map((post) => post.id));
  // What came by notification stays, unless it is older than the page while
  // older ones are left: the next page brings it, in its place.
  const edge = asked.at(-1)?.createdAt ?? Number.NEGATIVE_INFINITY;
  const extra = held.items.filter(
    (post) => !ids.has(post.id) && !(hasMore && post.createdAt <= edge),
  );
  const items = newestFirst([...shown, ...extra]);
  return { items, hasMore, loaded: true, loading: false, error: null, gone: null };
}

/** A page of older items, after what is held. */
export function withOlderPage(held: HeldPosts, page: Post[]): HeldPosts {
  const ids = new Set(held.items.map((post) => post.id));
  const gone = held.gone ?? {};
  const older = page
    .slice(0, POSTS_PAGE)
    .filter((post) => !ids.has(post.id))
    // Taken off the list after the daemon read the page.
    .filter((post) => !((gone[post.id] ?? Number.NEGATIVE_INFINITY) >= post.updatedAt));
  return {
    ...held,
    items: [...held.items, ...older],
    hasMore: page.length > POSTS_PAGE,
    loading: false,
    error: null,
    gone: null,
  };
}

/**
 * A `post.changed`: a new item goes in at its place, a changed one is
 * replaced (a rewritten one moves, it has a new time) and one taken off
 * the list leaves. An agent whose news was never read ignores it: the
 * first page brings it when that page opens. So does an item not held that
 * is no newer than the last held one while older ones are left: its page
 * brings it. With nothing held and older ones left there is no place to
 * put it, unless a first page is being read, which settles it.
 */
export function withPost(state: AppState, post: Post): Partial<AppState> | null {
  const held = state.posts[post.botId];
  if (!held) {
    return null;
  }
  if (post.dismissedAt !== null) {
    const items = held.items.filter((i) => i.id !== post.id);
    const gone = held.gone && { ...held.gone, [post.id]: post.updatedAt };
    return { posts: { ...state.posts, [post.botId]: { ...held, items, gone } } };
  }
  const known = held.items.some((i) => i.id === post.id);
  const last = held.items.at(-1);
  if (!known && held.hasMore) {
    const fits = last ? post.createdAt > last.createdAt : held.loading && held.gone !== null;
    if (!fits) {
      return null;
    }
  }
  const items = placed(held.items, post);
  return { posts: { ...state.posts, [post.botId]: { ...held, items } } };
}

/** Sets what is held of `botId`. */
export function withHeld(state: AppState, botId: BotId, held: HeldPosts): Partial<AppState> {
  return { posts: { ...state.posts, [botId]: held } };
}

/** Sets the news routine of `botId`; null when it has none. */
export function withFeed(state: AppState, botId: BotId, routineId: RoutineId | null) {
  return { feeds: { ...state.feeds, [botId]: routineId } };
}

/** What deleted agents held of the news leaves with them. */
export function withoutBotsNews(state: AppState, gone: Set<BotId>): Partial<AppState> {
  const keep = <T>(record: Record<BotId, T>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => !gone.has(id)));
  return { posts: keep(state.posts), feeds: keep(state.feeds) };
}

// What the "News" tab reads from the store (spec 49.5): plain functions over
// the state, and thin hooks over them.

import { useShallow } from "zustand/react/shallow";
import type { BotId, Post, Routine, RoutineId } from "../../lib/protocol.gen";
import type { AppState } from "../../store/app";
import { isMain } from "../../store/assistants";
import { useApp } from "../../store/context";
import { type HeldPosts, NO_POSTS } from "../../store/posts";
import { useLoadPosts } from "./useLoad";

/** What is held of `botId`'s news; nothing until its first page is asked for. */
export function heldOf(state: AppState, botId: BotId): HeldPosts {
  return state.posts[botId] ?? NO_POSTS;
}

/** The items of `botId` that are not read yet. */
export function unreadOf(state: AppState, botId: BotId): Post[] {
  return heldOf(state, botId).items.filter((post) => post.readAt === null);
}

/**
 * Whether `botId` has the News tab: the main assistant, and an agent that
 * was it for as long as it still has items, shown or older ones left.
 */
export function hasNews(state: AppState, botId: BotId): boolean {
  const held = heldOf(state, botId);
  return isMain(state, { id: botId }) || held.items.length > 0 || held.hasMore;
}

/** The routine that writes `botId`'s news, once it is known and still there. */
export function feedOf(state: AppState, botId: BotId): Routine | null {
  const id = state.feeds[botId];
  return (id && state.routines[id]) || null;
}

/**
 * Whether the app knows if `botId` has a news routine: the daemon said, and
 * the routine it named is in the app's list too.
 */
export function feedKnown(state: AppState, botId: BotId): boolean {
  const id = state.feeds[botId];
  return id === null || (id !== undefined && state.routines[id] !== undefined);
}

/**
 * The news routine the Routines tab leaves out: the main assistant's own,
 * which is managed in News. Once the agent is not the main one it is an
 * ordinary routine again.
 */
export function hiddenNewsRoutine(state: AppState, botId: BotId): RoutineId | null {
  return isMain(state, { id: botId }) ? (state.feeds[botId] ?? null) : null;
}

export interface Posts {
  /** Newest first. */
  items: Post[];
  /** True while something older than the last item is left to read. */
  hasMore: boolean;
  /** True once the first page was read. */
  loaded: boolean;
  /** True while a page is being read. */
  loading: boolean;
  error: string | null;
  /** Reads the next page of older items (the first page, if it failed). */
  more(): Promise<void>;
}

/** The items of `botId`; its first page is read when this is first used. */
export function usePosts(botId: BotId): Posts {
  const more = useLoadPosts(botId);
  const held = useApp((state) => heldOf(state, botId));
  return { ...held, more };
}

/** How many of `botId`'s items are not read: the number on the tab. */
export function useUnreadCount(botId: BotId): number {
  useLoadPosts(botId);
  return useApp((state) => unreadOf(state, botId).length);
}

/** Whether `botId` has the News tab. */
export function useHasNews(botId: BotId): boolean {
  useLoadPosts(botId);
  return useApp((state) => hasNews(state, botId));
}

/** The ids of the items of `botId` that are not read, in the list's order. */
export function useUnreadIds(botId: BotId): string[] {
  return useApp(useShallow((state) => unreadOf(state, botId).map((post) => post.id)));
}

export interface Feed {
  /** The routine that writes the news; null with none. */
  routine: Routine | null;
  /**
   * False until the daemon said whether there is one, and while the routine
   * it named is not in the app yet: the block waits.
   */
  known: boolean;
}

/** The news routine of `botId`. */
export function useFeed(botId: BotId): Feed {
  const routine = useApp((state) => feedOf(state, botId));
  const known = useApp((state) => feedKnown(state, botId));
  return { routine, known };
}

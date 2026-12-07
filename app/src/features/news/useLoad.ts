// Reading an agent's news (spec 49.5): the first page when its page opens,
// older ones on demand. What is held lives in the store (`store/posts.ts`),
// so a notification and a page read meet there.

import { useCallback, useEffect } from "react";
import { type BotloftApi, errorText } from "../../lib/api";
import type { BotId, Post } from "../../lib/protocol.gen";
import type { AppStore } from "../../store/app";
import { useApi, useApp, useAppStore } from "../../store/context";
import {
  type HeldPosts,
  NO_POSTS,
  needsFirstPage,
  POSTS_ASKED,
  readingFirst,
  readingOlder,
  withFirstPage,
  withHeld,
  withOlderPage,
} from "../../store/posts";

/** Marks what is held of `botId` with `change`. */
function update(store: AppStore, botId: BotId, change: (held: HeldPosts) => HeldPosts) {
  store.setState((state) => withHeld(state, botId, change(state.posts[botId] ?? NO_POSTS)));
}

async function read(
  store: AppStore,
  api: BotloftApi,
  botId: BotId,
  before: string | undefined,
  apply: (held: HeldPosts, page: Post[]) => HeldPosts,
) {
  // What is taken off the list while a page is read is kept for it.
  update(store, botId, before === undefined ? readingFirst : readingOlder);
  try {
    const page = await ask(api, botId, before);
    update(store, botId, (held) => apply(held, page));
  } catch (e) {
    update(store, botId, (held) => ({
      ...held,
      loading: false,
      error: errorText(e),
      gone: null,
    }));
  }
}

function ask(api: BotloftApi, botId: BotId, before: string | undefined) {
  return api.call("posts.list", { botId, limit: POSTS_ASKED, ...(before && { before }) });
}

/** Reads the first page, unless it was asked for already. */
export function loadFirstPage(store: AppStore, api: BotloftApi, botId: BotId): Promise<void> {
  if (!needsFirstPage(store.getState().posts[botId])) {
    return Promise.resolve();
  }
  return read(store, api, botId, undefined, withFirstPage);
}

/**
 * Reads the first page again (it failed, or every item held was taken off
 * the list and there is no last one to read after), or the next page of
 * older items.
 */
export function loadMore(store: AppStore, api: BotloftApi, botId: BotId): Promise<void> {
  const held = store.getState().posts[botId];
  if (held?.loading) {
    return Promise.resolve();
  }
  const before = held?.items.at(-1)?.id;
  if (!held?.loaded || before === undefined) {
    return read(store, api, botId, undefined, withFirstPage);
  }
  return read(store, api, botId, before, withOlderPage);
}

/**
 * Reads the first page of `botId`'s news once, when this first runs for it
 * (and again after a reconnection emptied the store). Returns `more`.
 */
export function useLoadPosts(botId: BotId): () => Promise<void> {
  const api = useApi();
  const store = useAppStore();
  const asked = useApp((state) => !needsFirstPage(state.posts[botId]));
  useEffect(() => {
    if (!asked) {
      void loadFirstPage(store, api, botId);
    }
  }, [asked, store, api, botId]);
  return useCallback(() => loadMore(store, api, botId), [store, api, botId]);
}

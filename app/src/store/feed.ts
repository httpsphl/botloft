// The routine that writes an agent's news (spec 49.5): read for the main
// assistant when it is known, and again when the main assistant changes.

import type { BotloftApi } from "../lib/api";
import type { BotId } from "../lib/protocol.gen";
import type { AppStore } from "./app";
import { withFeed } from "./posts";

/** Reads `posts.feed` of `botId` into the store; an older daemon has none. */
export function readFeed(store: AppStore, api: BotloftApi, botId: BotId): Promise<void> {
  return api.call("posts.feed", { botId }).then(
    (feed) => store.setState((state) => withFeed(state, botId, feed.routineId)),
    // Nothing to show then: the feed stays unknown, and the block stays out.
    () => {},
  );
}

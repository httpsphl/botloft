// What the owner does with the news (spec 49.5). Each returns its promise;
// the component shows what is pending and what failed.

import { useMemo } from "react";
import type { BotloftApi } from "../../lib/api";
import {
  type BotId,
  type Message,
  type NewsFeed,
  type Post,
  type PostId,
  type Routine,
  type RoutineId,
  type RoutineRun,
  RpcErrorCode,
} from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpcTypes";
import type { AppStore } from "../../store/app";
import { useApi, useAppStore } from "../../store/context";
import { readFeed } from "../../store/feed";
import { withFeed, withPost } from "../../store/posts";
import { systemZone } from "../routines/describe";
import { trackerActions } from "../trackers/actions";

/** Every day of the week, as `weekly` writes it (the daily summary's too). */
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/** The time the news is asked for until the owner picks another. */
export const DEFAULT_NEWS_TIME = "08:00";

export interface StartFeed {
  botId: BotId;
  /** The routine's name, in the owner's language. */
  name: string;
  /** What the owner wants to see, in their language. */
  prompt: string;
  /** "HH:MM", every day. */
  time: string;
}

export interface NewsActions {
  like(postId: PostId): Promise<Post>;
  unlike(postId: PostId): Promise<Post>;
  /** Takes the item off the list for good. */
  dismiss(postId: PostId): Promise<Post>;
  /** Marks every unread item of the agent as read; the number that changed. */
  read(botId: BotId): Promise<number>;
  /** Asks the main assistant for news at a time: `conflict` when it has a news routine. */
  startFeed(asked: StartFeed): Promise<NewsFeed>;
  /** Turns the news routine on or off. */
  setFeedEnabled(routineId: RoutineId, enabled: boolean): Promise<Routine>;
  /** Writes now, through the news routine; the run says whether it started. */
  runNow(routineId: RoutineId): Promise<RoutineRun>;
  /** Sends the text to the agent's chat as the owner's message. */
  send(botId: BotId, body: string): Promise<Message>;
}

export function newsActions(api: BotloftApi, store: AppStore): NewsActions {
  /** The answer is applied at once; the notification that follows changes nothing. */
  const act = async (postId: PostId, action: "like" | "unlike" | "dismiss") => {
    const post = await api.call("posts.act", { postId, action });
    const change = withPost(store.getState(), post);
    if (change) {
      store.setState(change);
    }
    return post;
  };
  return {
    like: (postId) => act(postId, "like"),
    unlike: (postId) => act(postId, "unlike"),
    dismiss: (postId) => act(postId, "dismiss"),
    read: async (botId) => (await api.call("posts.read", { botId })).read,
    startFeed: async ({ botId, name, prompt, time }) => {
      const feed = await api
        .call("posts.startFeed", {
          botId,
          name,
          prompt,
          schedule: { kind: "weekly", days: EVERY_DAY, time },
          timezone: systemZone(),
        })
        .catch(async (error: unknown) => {
          // It has one the app did not know of: the block becomes that one's.
          if (error instanceof RpcError && error.code === RpcErrorCode.conflict) {
            await readFeed(store, api, botId);
          }
          throw error;
        });
      store.setState((state) => withFeed(state, botId, feed.routineId));
      return feed;
    },
    setFeedEnabled: async (routineId, enabled) => {
      const routine = await api.call("routines.setEnabled", { routineId, enabled });
      store.getState().putRoutine(routine);
      return routine;
    },
    runNow: trackerActions(api).runNow,
    send: (botId, body) => api.call("messages.send", { botId, body }),
  };
}

export function useNewsActions(): NewsActions {
  const api = useApi();
  const store = useAppStore();
  return useMemo(() => newsActions(api, store), [api, store]);
}

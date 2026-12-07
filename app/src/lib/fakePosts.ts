// The fake daemon's `posts.*` methods (spec 49.5): the news the main
// assistant leaves for the owner, kept in memory. Items come from
// `add` (the agent's `post_news`) or from a tracker report.

import type { FakeBotloft, Handlers } from "./fake";
import { conflict, invalid, notFound } from "./fakeRules";
import type {
  BotId,
  ChatItemId,
  NewsFeed,
  Post,
  PostAction,
  PostId,
  PostSource,
  RoutineId,
  Tracker,
  TrackerId,
} from "./protocol.gen";

type PostMethods = Extract<keyof Handlers, `posts.${string}`>;

/** The daemon's limits (core `protocol/posts.rs`). */
const PAGE = 30;
const PAGE_MAX = 100;
const KEPT = 200;
const TITLE_MAX = 80;
const TEXT_MAX = 2_000;
const ICON_DEFAULT = "spark";

/** What an item is made from, as a test or a seed writes it. */
export interface NewPost {
  botId: BotId;
  title: string;
  text: string;
  icon?: string;
  action?: PostAction | null;
  cardId?: ChatItemId | null;
  trackerId?: TrackerId | null;
  source?: PostSource;
  liked?: boolean;
  /** Already read. */
  read?: boolean;
  /** Defaults to the fake's now. */
  at?: number;
}

export class FakePosts {
  /** In the order written; `ordered` is how the daemon keeps them. */
  readonly posts: Post[] = [];
  readonly feeds = new Map<BotId, RoutineId>();

  constructor(private readonly fake: FakeBotloft) {}

  handlers(): Pick<Handlers, PostMethods> {
    return {
      "posts.list": ({ botId, before, limit }) => {
        // An archived agent still answers, as in the daemon.
        this.fake.bot(botId, false);
        const posts = this.ordered();
        // The anchor may be dismissed: its place is read from any row.
        const anchor =
          before === undefined ? posts.length : posts.findIndex((post) => post.id === before);
        if (anchor < 0) {
          return [];
        }
        const all = posts
          .slice(0, anchor)
          .filter((post) => post.botId === botId && post.dismissedAt === null)
          .reverse();
        const size = Math.min(Math.max(limit ?? PAGE, 1), PAGE_MAX);
        return all.slice(0, size).map((post) => ({ ...post }));
      },
      "posts.act": ({ postId, action }) => {
        const post = this.post(postId);
        if (action === "dismiss") {
          if (post.dismissedAt === null) {
            post.dismissedAt = this.fake.now;
            post.readAt ??= this.fake.now;
            return this.changed(post);
          }
          return { ...post };
        }
        if (post.dismissedAt !== null) {
          throw conflict(`post ${postId} was dismissed`);
        }
        if (post.liked === (action === "like")) {
          return { ...post };
        }
        post.liked = action === "like";
        return this.changed(post);
      },
      "posts.read": ({ botId }) => {
        this.fake.bot(botId, false);
        const unread = this.posts.filter(
          (post) => post.botId === botId && post.dismissedAt === null && post.readAt === null,
        );
        for (const post of unread) {
          post.readAt = this.fake.now;
          this.changed(post);
        }
        return { read: unread.length };
      },
      "posts.feed": ({ botId }) => {
        this.fake.bot(botId, false);
        return this.feed(botId);
      },
      "posts.startFeed": ({ botId, name, prompt, schedule, timezone }) => {
        this.fake.bot(botId);
        if (!["weekly", "interval", "cron"].includes(schedule.kind)) {
          throw invalid("the news feed needs a weekly, interval or cron schedule");
        }
        if (this.fake.mainAssistantId !== botId) {
          throw invalid("only the main assistant has a news feed");
        }
        if (this.feed(botId).routineId !== null) {
          throw conflict(
            "this agent already has a news routine (it may be off): turn it on or change it",
          );
        }
        const routine = this.fake.routines.handlers()["routines.create"]({
          botId,
          name,
          prompt,
          schedule,
          timezone,
        });
        this.feeds.set(botId, routine.id);
        return this.feed(botId);
      },
    };
  }

  /** For tests and the preview: an item, announced like the daemon does. */
  add(asked: NewPost): Post {
    const at = asked.at ?? this.fake.now;
    const post: Post = {
      id: this.fake.id("pst"),
      botId: asked.botId,
      title: asked.title,
      text: asked.text,
      icon: asked.icon ?? ICON_DEFAULT,
      action: asked.action ?? null,
      cardId: asked.cardId ?? null,
      trackerId: asked.trackerId ?? null,
      source: asked.source ?? "agent",
      liked: asked.liked ?? false,
      readAt: asked.read ? at : null,
      dismissedAt: null,
      createdAt: at,
      updatedAt: at,
    };
    this.posts.push(post);
    // Only the newest KEPT stay, dismissed or not.
    const mine = this.ordered().filter((each) => each.botId === post.botId);
    for (const old of mine.slice(0, Math.max(0, mine.length - KEPT))) {
      this.posts.splice(this.posts.indexOf(old), 1);
    }
    return this.changed(post, false);
  }

  /** A feed already running, without going through `posts.startFeed`. */
  seedFeed(botId: BotId, routineId: RoutineId): NewsFeed {
    this.feeds.set(botId, routineId);
    return this.feed(botId);
  }

  /**
   * A tracker check that moved, with no need for the owner's attention,
   * leaves an item; one the owner has not read yet is rewritten in place.
   */
  fromTracker(tracker: Tracker, note: string | null): void {
    const title = tracker.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
    const text = (note ? `${tracker.status}\n\n${note}` : tracker.status).slice(0, TEXT_MAX);
    const last = this.ordered()
      .filter((post) => post.trackerId === tracker.id && post.dismissedAt === null)
      .at(-1);
    if (last && last.readAt === null) {
      last.title = title;
      last.text = text;
      // It keeps its row: among items of one millisecond it stays below.
      last.createdAt = this.fake.now;
      this.changed(last);
      return;
    }
    this.add({
      botId: tracker.botId,
      title,
      text,
      icon: tracker.kind === "goal" ? "target" : "eye",
      source: "tracker",
      trackerId: tracker.id,
    });
  }

  /**
   * `botId` stops being the main assistant: its feed routine is switched
   * off and announced, not archived, so it is off if the agent comes back.
   */
  stopFeed(botId: BotId): void {
    const id = this.feeds.get(botId);
    const routine = id === undefined ? undefined : this.fake.routines.routines.get(id);
    if (!routine?.enabled) {
      return;
    }
    routine.enabled = false;
    routine.nextRunAt = null;
    routine.updatedAt = this.fake.now;
    this.fake.emit({ name: "routine.changed", params: { ...routine } });
  }

  /** The agent was deleted: its items and its feed go with it. */
  forget(botId: BotId): void {
    this.posts.splice(0, this.posts.length, ...this.posts.filter((post) => post.botId !== botId));
    this.feeds.delete(botId);
  }

  /** Oldest first, as the daemon orders them: by time, then by row. */
  private ordered(): Post[] {
    return [...this.posts].sort((a, b) => a.createdAt - b.createdAt);
  }

  private feed(botId: BotId): NewsFeed {
    const id = this.feeds.get(botId);
    const routine = id === undefined ? undefined : this.fake.routines.routines.get(id);
    // The daemon archives an archived agent's routines; the fake only says
    // what the app would be told: no feed while the agent is archived.
    const live =
      routine && routine.archivedAt === null && this.fake.bot(botId, false).archivedAt === null;
    return { botId, routineId: live ? routine.id : null };
  }

  private post(id: PostId): Post {
    const post = this.posts.find((each) => each.id === id);
    if (!post) {
      throw notFound(`post ${id}`);
    }
    return post;
  }

  private changed(post: Post, bump = true): Post {
    if (bump) {
      // Always a new value, so a change is seen even within one millisecond.
      post.updatedAt = Math.max(this.fake.now, post.updatedAt + 1);
    }
    const copy = { ...post };
    this.fake.emit({ name: "post.changed", params: copy });
    return copy;
  }
}

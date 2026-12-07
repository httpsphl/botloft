// The main assistant's screen on the phone (spec 49.6): what it follows and
// the news it leaves, asked for when the screen opens and kept current by
// what the computer says changed. In memory only, like the conversations.

import type {
  FromPhone,
  PhoneTrackerAct,
  Post,
  PostAct,
  ToPhone,
  Tracker,
  TrackerUpdate,
} from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";

/** The word left on a tracker or item after the phone acted on it. */
export type ActWord = "started" | "checking" | "notStarted" | "failed";

/** The part of the phone's state that is about the main assistant's screen. */
export interface MainPart {
  /** The agent whose trackers and news are below; null before the screen opened. */
  mainFor: string | null;
  trackers: Tracker[];
  trackersLoaded: boolean;
  /** The newest of what each tracker's checks found, by tracker. */
  updates: Record<string, TrackerUpdate[]>;
  posts: Post[];
  postsLoaded: boolean;
  /** Older items are left to ask for. */
  postsMore: boolean;
  /** A page of older items is on its way. */
  postsOlder: boolean;
  /** Acts on their way, by the tracker or item they are about. */
  acting: Record<string, true>;
  /** The last word about an act, by the tracker or item, until it goes. */
  actWords: Record<string, ActWord>;
}

export const noMain: MainPart = {
  mainFor: null,
  trackers: [],
  trackersLoaded: false,
  updates: {},
  posts: [],
  postsLoaded: false,
  postsMore: false,
  postsOlder: false,
  acting: {},
  actWords: {},
};

/** Attention first, then active, paused and ended; the latest change first. */
export function sortTrackers(list: Tracker[], held: string | null = null): Tracker[] {
  const rank = (tracker: Tracker) =>
    tracker.attention || tracker.id === held ? 0 : { active: 1, paused: 2, done: 3 }[tracker.state];
  const moved = (tracker: Tracker) => tracker.changedAt ?? tracker.createdAt;
  return [...list].sort(
    (a, b) => rank(a) - rank(b) || moved(b) - moved(a) || b.id.localeCompare(a.id),
  );
}

/** Newest first, as the computer sends them. */
function newestFirst(list: Post[]): Post[] {
  return [...list].sort((a, b) => b.createdAt - a.createdAt);
}

export class MainTalk {
  private counter = 0;
  /** What each act on its way is about, by its id. */
  private readonly asked = new Map<string, { about: string; check: boolean }>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    /** How long a word about an act stays. */
    private readonly wordFor = 4000,
    /** How long an act may wait for the computer's answer. */
    private readonly actWait = 20000,
  ) {}

  /** Asks for the agent's trackers and first page of news. */
  open = async (botId: string): Promise<void> => {
    if (this.get().mainFor !== botId) {
      this.set({ ...noMain, mainFor: botId });
    }
    await this.send({ t: "main.trackers", botId });
    await this.send({ t: "main.posts", botId });
  };

  updatesOf = async (trackerId: string): Promise<void> => {
    await this.send({ t: "main.updates", trackerId });
  };

  /** Asks for the page before the last item held. */
  older = async (): Promise<void> => {
    const { mainFor, posts, postsMore, postsOlder } = this.get();
    const last = posts.at(-1);
    if (!mainFor || !last || !postsMore || postsOlder) {
      return;
    }
    this.set({ postsOlder: true });
    const sent = await this.send({ t: "main.posts", botId: mainFor, before: last.id });
    if (!sent) {
      this.set({ postsOlder: false });
    }
  };

  read = async (): Promise<void> => {
    const { mainFor } = this.get();
    if (mainFor) {
      await this.send({ t: "main.read", botId: mainFor });
    }
  };

  actOnTracker = (trackerId: string, action: PhoneTrackerAct): Promise<boolean> => {
    if (action === "seen") {
      // Quietly: the mark goes off when the computer says so, and the
      // buttons do not wait for it.
      this.counter += 1;
      const clientId = `${Date.now().toString(36)}-s${this.counter}`;
      return this.send({ t: "main.tracker", clientId, trackerId, action }).catch(() => false);
    }
    return this.act(trackerId, action === "check", (clientId) => ({
      t: "main.tracker",
      clientId,
      trackerId,
      action,
    }));
  };

  actOnPost = (postId: string, action: PostAct): Promise<boolean> =>
    this.act(postId, false, (clientId) => ({ t: "main.post", clientId, postId, action }));

  /** Whether `message` was about the main assistant's screen. */
  handle(message: ToPhone): boolean {
    const state = this.get();
    switch (message.t) {
      case "main.trackers":
        if (message.botId === state.mainFor) {
          this.set({ trackers: sortTrackers(message.trackers), trackersLoaded: true });
        }
        return true;
      case "main.tracker":
        this.tracker(message.tracker);
        return true;
      case "main.updates":
        this.set({ updates: { ...state.updates, [message.trackerId]: message.updates } });
        return true;
      case "main.posts":
        if (message.botId === state.mainFor) {
          const held = message.before ? state.posts : [];
          const fresh = message.posts.filter((post) => !held.some((one) => one.id === post.id));
          this.set({
            posts: [...held, ...fresh],
            postsLoaded: true,
            postsMore: message.more,
            postsOlder: false,
          });
        }
        return true;
      case "main.post":
        this.post(message.post);
        return true;
      case "main.acted": {
        const asked = this.asked.get(message.clientId);
        if (asked) {
          this.asked.delete(message.clientId);
          this.done(asked.about, wordFor(asked.check, message.ok, message.reason));
        }
        return true;
      }
      default:
        return false;
    }
  }

  private tracker(changed: Tracker): void {
    const state = this.get();
    if (changed.botId !== state.mainFor || !state.trackersLoaded) {
      return;
    }
    const others = state.trackers.filter((one) => one.id !== changed.id);
    const trackers = changed.archivedAt === null ? [...others, changed] : others;
    this.set({ trackers: sortTrackers(trackers) });
    // An open timeline follows what the checks find.
    if (state.updates[changed.id]) {
      void this.updatesOf(changed.id);
    }
  }

  private post(changed: Post): void {
    const state = this.get();
    if (changed.botId !== state.mainFor || !state.postsLoaded) {
      return;
    }
    const others = state.posts.filter((one) => one.id !== changed.id);
    if (changed.dismissedAt !== null) {
      this.set({ posts: others });
      return;
    }
    const held = state.posts.some((one) => one.id === changed.id);
    const last = state.posts.at(-1);
    // One older than what is held, with more left to ask for, comes with its page.
    if (!held && state.postsMore && last && changed.createdAt <= last.createdAt) {
      return;
    }
    this.set({ posts: newestFirst([...others, changed]) });
  }

  private async act(
    about: string,
    check: boolean,
    message: (clientId: string) => FromPhone,
  ): Promise<boolean> {
    if (this.get().acting[about]) {
      return false;
    }
    this.counter += 1;
    const clientId = `${Date.now().toString(36)}-m${this.counter}`;
    this.asked.set(clientId, { about, check });
    this.set({ acting: { ...this.get().acting, [about]: true } });
    const sent = await this.send(message(clientId)).catch(() => false);
    if (!sent) {
      this.asked.delete(clientId);
      this.done(about, "failed");
      return false;
    }
    this.later(about, this.actWait, () => {
      if (this.asked.delete(clientId)) {
        this.done(about, "failed");
      }
    });
    return true;
  }

  /** The act is over: the button comes back, with a word if there is one. */
  private done(about: string, word: ActWord | null): void {
    clearTimeout(this.timers.get(about));
    this.timers.delete(about);
    const acting = { ...this.get().acting };
    delete acting[about];
    const actWords = { ...this.get().actWords };
    if (word) {
      actWords[about] = word;
      this.later(about, this.wordFor, () => {
        const words = { ...this.get().actWords };
        delete words[about];
        this.timers.delete(about);
        this.set({ actWords: words });
      });
    } else {
      delete actWords[about];
    }
    this.set({ acting, actWords });
  }

  private later(about: string, ms: number, then: () => void): void {
    clearTimeout(this.timers.get(about));
    this.timers.set(about, setTimeout(then, ms));
  }
}

/** What to say after an act: a check says whether it started; others only fail. */
function wordFor(check: boolean, ok: boolean, reason: string | undefined): ActWord | null {
  if (ok) {
    return check ? "started" : null;
  }
  if (reason === "checking") {
    return "checking";
  }
  if (reason === "not_started") {
    return "notStarted";
  }
  return "failed";
}

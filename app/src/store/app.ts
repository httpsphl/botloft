// App state fed by the daemon: loaded on every (re)connection, then kept
// current by notifications (spec 11.3). `sync.ts` does the loading. Chats
// are not here: each open chat keeps its own page (spec 15.1).

import { createStore, type StoreApi } from "zustand/vanilla";
import type { Page as SettingsPage } from "../features/account/settingsIndex";
import { legacyFolds } from "../features/crews/collapsed";
import { legacyCrewOrder } from "../features/crews/crewOrder";
import type { BotloftApi, ConnectionState, ServerEvent } from "../lib/api";
import { withList } from "../lib/engineModels";
import type {
  Activity,
  AgentKind,
  AgentModel,
  Bot,
  BotId,
  BrowserState,
  ChatItemId,
  ClaudeModels,
  Conversation,
  ConversationId,
  Crew,
  CrewId,
  Delivery,
  MessageId,
  Question,
  QuestionId,
  Routine,
  RoutineId,
  Settings,
  SystemStatus,
  Task,
  TaskId,
  Tracker,
  TrackerId,
} from "../lib/protocol.gen";
import { type Call, withCall } from "./calls";
import {
  conversationActions,
  loadOpen,
  openConversationOf,
  rememberConversation,
  withConversation,
  withoutConversation,
} from "./conversations";
import { type HeldPosts, withFeed, withoutBotsNews, withPost } from "./posts";
import { withQuestion } from "./questions";
import {
  loadKeptFailures,
  loadMarked,
  loadSeen,
  loadSeenSince,
  seenActions,
  seenKey,
  withReply,
} from "./seen";
import { withTracker } from "./trackers";

/** A part of Settings the rest of the app opens them on (the search's "Go to" any of them). */
export type SettingsPart = SettingsPage;

/** A panel beside a bot's chat (spec 15.1). */
export type BotPanel =
  | "overview"
  | "details"
  | "files"
  | "browser"
  | "screens"
  | "document"
  | "terminal"
  | "desktop";

export interface AppState {
  connection: ConnectionState;
  /** True once crews and bots arrived from the current connection. */
  loaded: boolean;
  loadError: string | null;
  /**
   * Parts of the first read that failed (method -> raw error text), apart from
   * the crews and agents, which are `loadError`. Each goes when its read works
   * (spec 15.1).
   */
  missed: Record<string, string>;
  /** Reads again what failed; set by `syncStore`. Settles when done, never rejects. */
  reload(): Promise<void>;
  system: SystemStatus | null;
  /** The daemon's part of Settings (spec 11.2); null until read, or from an older daemon. */
  settings: Settings | null;
  /**
   * The Claude models of the owner's account and the new ones to answer
   * about (spec 53); null until read, or from an older daemon.
   */
  models: ClaudeModels | null;
  crews: Record<CrewId, Crew>;
  bots: Record<BotId, Bot>;
  /**
   * Each bot's conversation-list line (spec 8.3). Kept apart from the bot:
   * it changes with every chat item, and a new bot object re-renders
   * everything that shows the bot.
   */
  activity: Record<BotId, Activity | null>;
  /**
   * Deliveries by message (each message has one): the most recently
   * updated ones and every dead one, then every change.
   */
  deliveries: Record<MessageId, Delivery>;
  /** Messages bots sent each other since the app connected (`calls.ts`). */
  calls: Record<MessageId, Call>;
  tasks: Record<TaskId, Task>;
  /** Every routine that is not archived (spec 20), then every change. */
  routines: Record<RoutineId, Routine>;
  /** What the main assistant follows, not archived (spec 49.4), then every change. */
  trackers: Record<TrackerId, Tracker>;
  /** The news of each agent whose page opened (spec 49.5, `posts.ts`). */
  posts: Record<BotId, HeldPosts>;
  /** Each agent's news routine, null with none; absent until read (spec 49.5). */
  feeds: Record<BotId, RoutineId | null>;
  /** The bots' browsers that are not closed (spec 21.7), then every change. */
  browsers: Record<BotId, BrowserState>;
  /** Questions waiting for the owner (spec 23.5), then every change. */
  questions: Record<QuestionId, Question>;
  /** A page open in the middle instead of a crew or a bot. */
  page: Page;
  /** The chat item a search result opened, to show it (spec 8.8). */
  focus: { botId: BotId; itemId: ChatItemId } | null;
  /** Where Settings opens the Permissions page, until it is shown (spec 15.1). */
  permissionsAt: PermissionsAt | null;
  /** A part of the settings to open them on, from elsewhere in the app. */
  settingsPart: SettingsPart | null;
  /** The agent that part opens on (Keys), until the part takes it. */
  settingsBotId: BotId | null;
  /**
   * When the owner last looked at each bot's chat (`seen.ts`), for unread
   * replies and failed routine runs.
   */
  seenAt: Record<BotId, number>;
  /** Replies before this count as seen (`loadSeenSince`). */
  seenSince: number;
  /** When each bot last finished a reply (`Bot.lastReplyAt`), then every new one. */
  replyAt: Record<BotId, number>;
  /** Bots the owner marked unread themselves, until they open them again. */
  markedUnread: Record<BotId, true>;
  /** Bots marked read while a routine of theirs had failed: the failure stays. */
  keptFailures: Record<BotId, true>;
  /**
   * The panel the owner left beside each bot's chat (null: closed), so it is
   * back when they come back to the bot. Kept until the app closes (spec 15.1).
   * A bot not in here opens with its overview (spec 33.2).
   */
  panels: Record<BotId, BotPanel | null>;
  /** The conversations of each agent whose chat opened (spec 40.7), main first. */
  conversations: Record<BotId, Conversation[]>;
  /** The conversation each agent's chat is on (`conversations.ts`). */
  openConversations: Record<BotId, ConversationId>;
  /** The crews as the owner arranged them, the same in every app and the phone (spec 15.1). */
  crewOrder: CrewId[];
  /** Arranges the crews here at once, then on the daemon for everyone. */
  arrangeCrews(ids: CrewId[]): void;
  /** The crews folded in the sidebar, kept by the daemon (spec 15.1). */
  foldedCrews: CrewId[];
  /** Folds exactly these crews here at once, then on the daemon. */
  foldCrews(ids: CrewId[]): void;
  /** The assistant the app opens on, kept by the daemon (spec 49.1); `mainAssistant` reads it. */
  mainAssistantId: BotId | null;
  /** Whether this Botloft knows main assistants: it answered `assistants.main` or told a change. */
  knowsMain: boolean;
  /** Keeps what the daemon answered to `assistants.setMain`. */
  putMainAssistant(botId: BotId | null): void;
  selectedCrewId: CrewId | null;
  selectedBotId: BotId | null;
  selectCrew(crewId: CrewId | null): void;
  selectBot(botId: BotId): void;
  openPage(page: Exclude<Page, null>): void;
  /** Where the owner was before the pages of the rail: a crew (an assistant's
   *  hidden one too), the assistants, or neither. */
  cameFrom: CrewId | "assistants" | null;
  /** Opens Settings on the Permissions page, at a tab and an agent. */
  openPermissions(at: PermissionsAt): void;
  /** Opens Settings on a part, on one agent where the part has a choice. */
  openSettingsPart(part: SettingsPart, botId?: BotId): void;
  /** The part took its agent. */
  clearSettingsBotId(): void;
  clearSettingsPart(): void;
  /** The Permissions page took where to open. */
  clearPermissionsAt(): void;
  /** Opens the bot's chat at one of its items, in its conversation when given (spec 40.7). */
  openAt(botId: BotId, itemId: ChatItemId, conversationId?: ConversationId): void;
  setPanel(botId: BotId, panel: BotPanel | null): void;
  /** Reads the agent's conversations. */
  loadConversations(botId: BotId): Promise<void>;
  /** Opens the agent's chat on one of its conversations. */
  openConversation(botId: BotId, conversationId: ConversationId): void;
  /** Opens a new conversation of the agent, and its chat on it. */
  /** A new conversation, opened; with `title`, already named (spec 49.9). */
  newConversation(botId: BotId, title?: string): Promise<Conversation>;
  /** The owner is looking at the bot's chat: what it said so far is seen. */
  markSeen(botId: BotId): void;
  /** The same for one conversation of the bot (spec 40.7). */
  markSeenIn(botId: BotId, conversationId: ConversationId): void;
  /** Marks every reply of these bots as read, in all their conversations, without opening them. */
  markRead(botIds: BotId[]): void;
  /** Marks the bot unread until its chat is opened; leaves it if it is open. */
  markUnread(botId: BotId): void;
  /** Applies a record a call returned, before its notification arrives. */
  putCrew(crew: Crew): void;
  putBot(bot: Bot): void;
  /** Applies a delete a call returned, before its notification arrives. */
  dropCrew(crewId: CrewId): void;
  dropBot(botId: BotId): void;
  putDelivery(delivery: Delivery): void;
  putRoutine(routine: Routine): void;
  putBrowser(browser: BrowserState): void;
  putSettings(settings: Settings | null): void;
  putSystem(system: SystemStatus): void;
  putModels(models: ClaudeModels): void;
  /** What Antigravity or Codex listed just now. */
  putEngineModels(engine: AgentKind, list: AgentModel[]): void;
}

export type AppStore = StoreApi<AppState>;

/**
 * The search (spec 8.8), the library (spec 51), every routine (spec 20.9),
 * the links between crews (spec 10.4), the agency (spec 26.5), the agents'
 * tools, Settings (spec 15.1) or the assistants (spec 46.5).
 */
export type Page =
  | "search"
  | "library"
  | "routines"
  | "links"
  | "agency"
  | "tools"
  | "settings"
  | "assistants"
  | null;

/** A tab of the Permissions page in Settings (spec 15.1). */
export type PermissionsTab = "desktop" | "sites" | "rules" | "crews" | "chrome";

export interface PermissionsAt {
  tab: PermissionsTab;
  /** The agent chosen; `null` for all of them. */
  botId: BotId | null;
}

const byCreation = <T extends { createdAt: number; id: string }>(a: T, b: T) =>
  a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** The owner's crews: the Maker's own is not one of them (spec 36.2). */
export function crewList(state: AppState): Crew[] {
  return Object.values(state.crews)
    .filter((crew) => !crew.system)
    .sort(byCreation);
}

/** The Maker (spec 36.2), alone in a crew Botloft keeps for it. */
export function makerBot(state: AppState): Bot | null {
  const crew = Object.values(state.crews).find((each) => each.system === "maker");
  if (!crew) {
    return null;
  }
  return Object.values(state.bots).find((bot) => bot.crewId === crew.id) ?? null;
}

/** The bot's conversation-list line; see [`AppState.activity`]. */
export function activityOf(state: AppState, botId: BotId): Activity | null {
  return state.activity[botId] ?? null;
}

export function botsOf(state: AppState, crewId: CrewId): Bot[] {
  return Object.values(state.bots)
    .filter((bot) => bot.crewId === crewId)
    .sort(byCreation);
}

/** Deliveries that gave up, newest first. */
export function deadDeliveries(state: AppState): Delivery[] {
  return Object.values(state.deliveries)
    .filter((delivery) => delivery.state === "dead")
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function tasksOf(state: AppState, crewId: CrewId): Task[] {
  return Object.values(state.tasks)
    .filter((task) => task.crewId === crewId)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}

export function createAppStore(api: BotloftApi): AppStore {
  return createStore<AppState>()((set, get) => {
    /** Opens a bot's chat; with `focus`, at that item, even if it is open. */
    const openBot = (botId: BotId, focus: AppState["focus"]) => {
      const bot = get().bots[botId];
      if (!bot) {
        return;
      }
      const change = { selectedCrewId: bot.crewId, selectedBotId: botId, page: null, focus };
      if (get().selectedBotId !== botId || get().page) {
        // What the chat opens on is seen, not the agent's other conversations.
        get().markSeenIn(botId, openConversationOf(get(), botId));
        set(change);
      } else if (focus) {
        set({ focus });
      }
    };
    return {
      connection: api.connection(),
      loaded: false,
      loadError: null,
      missed: {},
      reload: () => Promise.resolve(),
      system: null,
      settings: null,
      models: null,
      crews: {},
      bots: {},
      activity: {},
      deliveries: {},
      calls: {},
      tasks: {},
      routines: {},
      trackers: {},
      posts: {},
      feeds: {},
      browsers: {},
      questions: {},
      page: null,
      focus: null,
      permissionsAt: null,
      settingsPart: null,
      settingsBotId: null,
      seenAt: loadSeen(),
      seenSince: loadSeenSince(),
      replyAt: {},
      markedUnread: loadMarked(),
      keptFailures: loadKeptFailures(),
      panels: {},
      conversations: {},
      openConversations: loadOpen(),
      crewOrder: legacyCrewOrder(),
      arrangeCrews: (ids) => {
        set({ crewOrder: ids });
        // An older daemon keeps no order: this one lasts until the app closes.
        api.call("crews.setOrder", { crewIds: ids }).catch(() => {});
      },
      foldedCrews: legacyFolds(),
      foldCrews: (ids) => {
        set({ foldedCrews: ids });
        // An older daemon keeps no folds: these last until the app closes.
        api.call("crews.setFolds", { crewIds: ids }).catch(() => {});
      },
      mainAssistantId: null,
      knowsMain: false,
      putMainAssistant: (botId) => set({ mainAssistantId: botId }),
      selectedCrewId: null,
      selectedBotId: null,
      selectCrew: (crewId) => {
        const { selectedCrewId, selectedBotId, page } = get();
        if (selectedCrewId !== crewId || selectedBotId !== null || page) {
          set({ selectedCrewId: crewId, selectedBotId: null, page: null, focus: null });
        }
      },
      selectBot: (botId) => openBot(botId, null),
      openAt: (botId, itemId, conversationId) => {
        if (conversationId) {
          rememberConversation(get, set, botId, conversationId);
        }
        openBot(botId, { botId, itemId });
      },
      cameFrom: null,
      openPage: (page) => {
        if (get().page !== page) {
          set((state) => ({ page, ...leaving(state) }));
        }
      },
      openPermissions: (at) =>
        set((state) => ({ page: "settings", ...leaving(state), permissionsAt: at })),
      clearPermissionsAt: () => set({ permissionsAt: null }),
      openSettingsPart: (part, botId) =>
        set((state) => ({
          page: "settings",
          ...leaving(state),
          settingsPart: part,
          settingsBotId: botId ?? null,
        })),
      clearSettingsBotId: () => set({ settingsBotId: null }),
      clearSettingsPart: () => set({ settingsPart: null }),
      ...seenActions(get, set, api),
      ...conversationActions(get, set, api),
      setPanel: (botId, panel) => set((state) => ({ panels: { ...state.panels, [botId]: panel } })),
      putCrew: (crew) => set((state) => withCrew(state, crew)),
      putBot: (bot) => set((state) => withBot(state, bot)),
      dropCrew: (crewId) => set((state) => withoutCrew(state, crewId)),
      dropBot: (botId) => set((state) => withoutBots(state, [botId])),
      putRoutine: (routine) => set((state) => withRoutine(state, routine)),
      putBrowser: (browser) => set((state) => withBrowser(state, browser)),
      putSettings: (settings) => set({ settings }),
      putSystem: (system) => set({ system }),
      putModels: (models) => set({ models }),
      putEngineModels: (engine, list) =>
        set(({ models }) => ({ models: withList(models, engine, list) })),
      putDelivery: (delivery) =>
        set((state) => ({ deliveries: { ...state.deliveries, [delivery.messageId]: delivery } })),
    };
  });
}

/** What a page closes, and where the owner was. */
function leaving({ page, selectedCrewId, cameFrom }: AppState) {
  const from = page === null ? selectedCrewId : page === "assistants" ? page : cameFrom;
  return { selectedCrewId: null, selectedBotId: null, cameFrom: from };
}

function withCrew(state: AppState, crew: Crew): Partial<AppState> {
  if (crew.archivedAt === null) {
    return { crews: { ...state.crews, [crew.id]: crew } };
  }
  const { [crew.id]: _gone, ...crews } = state.crews;
  const bots = Object.fromEntries(
    Object.entries(state.bots).filter(([, bot]) => bot.crewId !== crew.id),
  );
  const selected = state.selectedCrewId === crew.id;
  return {
    crews,
    bots,
    selectedCrewId: selected ? null : state.selectedCrewId,
    selectedBotId: selected ? null : state.selectedBotId,
  };
}

function withBot(state: AppState, bot: Bot): Partial<AppState> {
  if (bot.archivedAt === null) {
    // An open agent that moved stays open, in its new place (spec 46.8).
    const moved = state.selectedBotId === bot.id && state.selectedCrewId !== bot.crewId;
    return {
      bots: { ...state.bots, [bot.id]: bot },
      activity: { ...state.activity, [bot.id]: bot.lastActivity },
      replyAt: withReply(state.replyAt, bot.id, bot.lastReplyAt),
      ...(moved && { selectedCrewId: bot.crewId }),
    };
  }
  const { [bot.id]: _gone, ...bots } = state.bots;
  return { bots, selectedBotId: state.selectedBotId === bot.id ? null : state.selectedBotId };
}

/** Without the entries of `record` that fail `keep`. */
function kept<T>(record: Record<string, T>, keep: (value: T) => boolean): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => keep(value)));
}

/**
 * Deleted bots leave with what was theirs (spec 7.6): the daemon sends no
 * notification for each routine, task and delivery that went with them.
 */
function withoutBots(state: AppState, botIds: BotId[]): Partial<AppState> {
  const gone = new Set(botIds);
  return {
    bots: kept(state.bots, (bot) => !gone.has(bot.id)),
    activity: Object.fromEntries(Object.entries(state.activity).filter(([id]) => !gone.has(id))),
    replyAt: Object.fromEntries(Object.entries(state.replyAt).filter(([id]) => !gone.has(id))),
    routines: kept(state.routines, (routine) => !gone.has(routine.botId)),
    trackers: kept(state.trackers, (tracker) => !gone.has(tracker.botId)),
    ...withoutBotsNews(state, gone),
    browsers: kept(state.browsers, (browser) => !gone.has(browser.botId)),
    questions: kept(state.questions, (question) => !gone.has(question.botId)),
    deliveries: kept(state.deliveries, (delivery) => !gone.has(delivery.botId)),
    calls: kept(state.calls, (call) => !gone.has(call.fromBotId) && !gone.has(call.toBotId)),
    tasks: kept(
      state.tasks,
      (task) => !gone.has(task.requesterBotId) && !gone.has(task.assigneeBotId),
    ),
    selectedBotId:
      state.selectedBotId !== null && gone.has(state.selectedBotId) ? null : state.selectedBotId,
  };
}

function withoutCrew(state: AppState, crewId: CrewId): Partial<AppState> {
  const bots = Object.values(state.bots).filter((bot) => bot.crewId === crewId);
  const selected = state.selectedCrewId === crewId;
  return {
    ...withoutBots(
      state,
      bots.map((bot) => bot.id),
    ),
    crews: kept(state.crews, (crew) => crew.id !== crewId),
    selectedCrewId: selected ? null : state.selectedCrewId,
    selectedBotId: selected ? null : state.selectedBotId,
  };
}

export function applyEvent(state: AppState, event: ServerEvent): Partial<AppState> | null {
  switch (event.name) {
    case "crew.changed":
      return withCrew(state, event.params);
    case "crew.deleted":
      return withoutCrew(state, event.params.crewId);
    case "crews.ordered":
      return { crewOrder: event.params.crewIds };
    case "crews.folded":
      return { foldedCrews: event.params.crewIds };
    case "models.changed":
      return { models: event.params };
    case "assistants.mainChanged":
      return { mainAssistantId: event.params.botId, knowsMain: true };
    case "bot.changed":
      return withBot(state, event.params);
    case "bot.deleted":
      return withoutBots(state, [event.params.botId]);
    case "bot.state": {
      const bot = state.bots[event.params.botId];
      if (!bot) {
        return null;
      }
      const { state: botState, generation } = event.params;
      return { bots: { ...state.bots, [bot.id]: { ...bot, state: botState, generation } } };
    }
    case "bot.context": {
      const bot = state.bots[event.params.botId];
      if (!bot) {
        return null;
      }
      return { bots: { ...state.bots, [bot.id]: { ...bot, context: event.params.context } } };
    }
    case "bot.background": {
      const bot = state.bots[event.params.botId];
      if (!bot) {
        return null;
      }
      return { bots: { ...state.bots, [bot.id]: { ...bot, background: event.params.tasks } } };
    }
    case "bot.todos": {
      const bot = state.bots[event.params.botId];
      if (!bot) {
        return null;
      }
      return { bots: { ...state.bots, [bot.id]: { ...bot, todos: event.params.todos } } };
    }
    case "chat.item": {
      const { item, activity } = event.params;
      if (!state.bots[item.botId] || !activity) {
        return null;
      }
      const reply = item.body.kind === "reply" ? item.updatedAt : null;
      return {
        activity: { ...state.activity, [item.botId]: activity },
        replyAt: withReply(state.replyAt, seenKey(item.botId, item.conversationId), reply),
      };
    }
    case "conversation.changed":
      return withConversation(state, event.params);
    case "conversation.deleted":
      return withoutConversation(state, event.params);
    case "message.created":
      return withCall(state, event.params);
    case "delivery.changed":
      return { deliveries: { ...state.deliveries, [event.params.messageId]: event.params } };
    case "task.changed":
      return { tasks: { ...state.tasks, [event.params.id]: event.params } };
    case "routine.changed":
      return withRoutine(state, event.params);
    case "tracker.changed":
      return withTracker(state, event.params);
    case "post.changed":
      return withPost(state, event.params);
    case "browser.changed":
      return withBrowser(state, event.params);
    case "question.changed":
      return withQuestion(state, event.params);
    case "routine.run": {
      const routine = state.routines[event.params.routineId];
      const last = routine?.lastRun;
      // The notification of a newer run may arrive before its routine's.
      if (!routine || (last && last.id > event.params.id)) {
        return null;
      }
      return withRoutine(state, { ...routine, lastRun: event.params });
    }
    default:
      return null;
  }
}

/** Adds or replaces a browser; a closed one leaves the store. */
function withBrowser(state: AppState, browser: BrowserState): Partial<AppState> {
  const { [browser.botId]: _, ...rest } = state.browsers;
  return {
    // Closed is no browser, unless it is open in a window of its own.
    browsers:
      browser.status === "closed" && !browser.window ? rest : { ...rest, [browser.botId]: browser },
  };
}

/**
 * Adds or replaces a routine; an archived one leaves the store, and is the
 * news routine of its agent no more (spec 49.5).
 */
function withRoutine(state: AppState, routine: Routine): Partial<AppState> {
  const { [routine.id]: _, ...rest } = state.routines;
  if (routine.archivedAt === null) {
    return { routines: { ...rest, [routine.id]: routine } };
  }
  const fed = state.feeds[routine.botId] === routine.id;
  return { routines: rest, ...(fed && withFeed(state, routine.botId, null)) };
}

/** The routines of `botId`, oldest first. */
export function routinesOf(state: AppState, botId: BotId): Routine[] {
  return Object.values(state.routines)
    .filter((routine) => routine.botId === botId)
    .sort(byCreation);
}

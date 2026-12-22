// FakeBotloft: an in-memory daemon for component tests (spec 15.1). It
// follows the daemon's rules closely enough for the UI: validation,
// handles, archiving, and the notifications each change sends.

import type { BotloftApi } from "./api";
import { FakeAllow } from "./fakeAllow";
import { moveHandlers } from "./fakeAssistants";
import { autoBackupHandlers } from "./fakeAutoBackup";
import { backupHandlers } from "./fakeBackup";
import { botHandlers } from "./fakeBots";
import { FakeBrowser } from "./fakeBrowser";
import { FakeCards } from "./fakeCards";
import { catalogHandlers } from "./fakeCatalog";
import { FakeChanges } from "./fakeChanges";
import { FakeChat } from "./fakeChat";
import { FakeChrome } from "./fakeChrome";
import { cloudHandlers } from "./fakeCloud";
import { FakeConversation } from "./fakeConversation";
import { FakeConversations } from "./fakeConversations";
import { FakeCrewAccess } from "./fakeCrewAccess";
import { crewLogoHandlers } from "./fakeCrewLogo";
import { crewOrderHandlers } from "./fakeCrewOrder";
import { crewHandlers } from "./fakeCrews";
import { FakeDesktop } from "./fakeDesktop";
import { deviceHandlers } from "./fakeDevices";
import { driveHandlers } from "./fakeDrive";
import { FakeFiles } from "./fakeFiles";
import { homeHandlers } from "./fakeHome";
import { FakeImports } from "./fakeImports";
import { instructionsHandlers } from "./fakeInstructions";
import { FakeKeys } from "./fakeKeys";
import { FakeLesson } from "./fakeLesson";
import { FakeLinks } from "./fakeLinks";
import { FakeLogins } from "./fakeLogins";
import { mainAssistantHandlers } from "./fakeMainAssistant";
import { FakeMaker } from "./fakeMaker";
import { mascotHandlers } from "./fakeMascot";
import { FakeMcp } from "./fakeMcp";
import { FakeMemoryNotes } from "./fakeMemoryNotes";
import { mobileHandlers } from "./fakeMobile";
import { FakeModels } from "./fakeModels";
import { FakeSites } from "./fakePermissions";
import { FakePlugins } from "./fakePlugins";
import { FakePosts } from "./fakePosts";
import { FakeQuestions } from "./fakeQuestions";
import { FakeReactions } from "./fakeReactions";
import { FakeRoutines } from "./fakeRoutines";
import { conflict, invalid, notFound, slugify } from "./fakeRules";
import { FakeScreens } from "./fakeScreens";
import { searchHandlers } from "./fakeSearch";
import { FakeSkills } from "./fakeSkills";
import { storageHandlers } from "./fakeStorage";
import { FakeTrackers } from "./fakeTrackers";
import { uploadHandlers } from "./fakeUploads";
import { type FakeCostPart, usageHandlers } from "./fakeUsage";
import { FakeVersions } from "./fakeVersions";
import {
  type BackgroundTask,
  type Bot,
  type BotId,
  type BotState,
  type ContextUsage,
  type Crew,
  type CrewId,
  type MachineLimits,
  PROTOCOL_VERSION,
  type Settings,
  type SystemStatus,
  type TodoItem,
} from "./protocol.gen";
import type {
  ConnectionState,
  Method,
  Params,
  ParamsArg,
  Result,
  RpcError,
  ServerEvent,
} from "./rpc";

export type Handlers = { [M in Method]: (params: Params<M>) => Result<M> };

/** Shared by every fake, so ids never repeat between tests (caches key on them). */
let counter = 0;

export class FakeBotloft implements BotloftApi {
  readonly crews = new Map<CrewId, Crew>();
  readonly bots = new Map<BotId, Bot>();
  /** The main assistant (spec 49.1), as `fakeMainAssistant.ts` keeps it. */
  mainAssistantId: BotId | null = null;
  system: SystemStatus = {
    daemonVersion: "0.1.0",
    protocol: PROTOCOL_VERSION,
    uptimeMs: 1000,
    claudeVersion: "2.1.284",
    runtimeError: null,
    claudePath: "C:\\Users\\owner\\.local\\bin\\claude.exe",
    claudeSignedIn: true,
    apiKeyInEnv: false,
    account: {
      name: "Ana Lima",
      claude: { email: "ana@example.com", plan: "max", organization: null },
    },
    deliveries: { pending: 0, dead: 0 },
    usage: null,
    enabledAgents: ["claude"],
    agentChecks: [],
    agentUsage: [],
    server: false,
  };
  /** How many times the app asked for a new Claude Code check. */
  refreshes = 0;
  /** How many times an app on another computer asked Botloft to restart (spec 42.7). */
  restarts = 0;
  settings: Settings = {
    startWithWindows: true,
    keepAwake: true,
    approvalWaitMinutes: 60,
    sleepAfterMinutes: 30,
    defaultAgent: "claude",
    showExperimentalAgents: false,
    makerBuildsWithoutAsking: false,
    historyDays: 0,
    maxRunning: 0,
    updateClaude: true,
  };
  /** What the server lets Botloft take (spec 42.4). */
  limits: MachineLimits = { cpus: 4, agentsAwake: 0, agentsMax: 0, changeable: false };
  /** What the owner wrote for every agent (spec 7.10). */
  ownerInstructions = "";
  /** Folders the owner sent to the Recycle Bin with a delete, in order. */
  readonly recycled: string[] = [];
  /** Why the next folder cannot go to the bin, if it cannot. */
  recycleError: string | null = null;
  /** Every call, in order. */
  readonly calls: { method: Method; params: unknown }[] = [];
  readonly chat = new FakeChat(this);
  readonly allow = new FakeAllow(this);
  readonly crewAccess = new FakeCrewAccess(this);
  readonly links = new FakeLinks(this);
  readonly desktop = new FakeDesktop(this);
  readonly sites = new FakeSites(this);
  readonly chrome = new FakeChrome(this);
  readonly skills = new FakeSkills(this);
  readonly plugins = new FakePlugins(this);
  readonly mcp = new FakeMcp(this);
  readonly logins = new FakeLogins(this);
  readonly conversations = new FakeConversations(this);
  /** The language the app last told, as the daemon keeps it (spec 24.7). */
  locale: string | null = null;
  readonly conversation = new FakeConversation(this);
  readonly routines = new FakeRoutines(this);
  readonly trackers = new FakeTrackers(this);
  /** The news the main assistant leaves (spec 49.5). */
  readonly posts = new FakePosts(this);
  /** The history of each bot's memory and instructions (spec 8.10). */
  readonly versions = new FakeVersions(this);
  readonly memoryNotes = new FakeMemoryNotes(this);
  readonly models = new FakeModels(this);
  readonly files = new FakeFiles(this);
  readonly browser = new FakeBrowser(this);
  readonly screens = new FakeScreens(this);
  readonly questions = new FakeQuestions(this);
  /** The cards bots show in their chats (spec 8.11). */
  readonly cards = new FakeCards(this);
  readonly keys = new FakeKeys(this);
  readonly changes = new FakeChanges();
  readonly reactions = new FakeReactions(this);
  readonly lesson = new FakeLesson(this);
  readonly maker = new FakeMaker(this);
  readonly imports = new FakeImports(this);
  /** Clock for created and updated times. */
  now = Date.now();
  /** What the bots' turns cost, as the daemon's `turn_costs` (spec 8.7). */
  costParts: FakeCostPart[] = [];
  closed = false;
  private state: ConnectionState = { kind: "open", daemonVersion: "0.1.0" };
  private readonly listeners = new Set<(event: ServerEvent) => void>();
  private readonly connectionListeners = new Set<(state: ConnectionState) => void>();
  private readonly failures = new Map<Method, RpcError>();

  call<M extends Method>(method: M, ...params: ParamsArg<M>): Promise<Result<M>> {
    this.calls.push({ method, params: params[0] });
    const failure = this.failures.get(method);
    if (failure) {
      this.failures.delete(method);
      return Promise.reject(failure);
    }
    try {
      const handler = this.handlers[method] as (params: unknown) => Result<M>;
      return Promise.resolve(structuredClone(handler(params[0])));
    } catch (error) {
      return Promise.reject(error);
    }
  }

  subscribe(listener: (event: ServerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connection(): ConnectionState {
    return this.state;
  }

  onConnection(listener: (state: ConnectionState) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  /** Satisfies `Client`; records that the app let go of the connection. */
  close(): void {
    this.closed = true;
  }

  // Test helpers.

  /** The next call to `method` fails with `error`. */
  failNext(method: Method, error: RpcError): void {
    this.failures.set(method, error);
  }

  /** Sends a notification, unless disconnected: then it is lost, as on a socket. */
  emit(event: ServerEvent): void {
    if (this.state.kind !== "open") {
      return;
    }
    for (const listener of this.listeners) {
      listener(structuredClone(event));
    }
  }

  setConnection(state: ConnectionState): void {
    this.state = state;
    for (const listener of this.connectionListeners) {
      listener(state);
    }
  }

  addCrew(name: string): Crew {
    return this.handlers["crews.create"]({ name });
  }

  addBot(crewId: CrewId, name: string, role = ""): Bot {
    return this.handlers["bots.create"]({ crewId, name, role, instructions: "" });
  }

  setBotState(botId: BotId, state: BotState, generation?: number): void {
    const bot = this.bot(botId);
    bot.state = state;
    bot.generation = generation ?? bot.generation ?? 1;
    this.emit({ name: "bot.state", params: { botId, state, generation: bot.generation } });
    this.conversations.mainChanged(botId);
  }

  /** What Claude Code tells about the bot's conversation (spec 8.6). */
  setContext(botId: BotId, context: ContextUsage | null): void {
    this.bot(botId).context = context;
    this.emit({ name: "bot.context", params: { botId, context } });
    this.conversations.mainChanged(botId);
  }

  /** What the bot left running in the background (spec 33.4). */
  setBackground(botId: BotId, tasks: BackgroundTask[]): void {
    this.bot(botId).background = tasks;
    this.emit({ name: "bot.background", params: { botId, tasks } });
    this.conversations.mainChanged(botId);
  }

  /** The steps the bot keeps for what it is doing (spec 45). */
  setTodos(botId: BotId, todos: TodoItem[]): void {
    this.bot(botId).todos = todos;
    this.emit({ name: "bot.todos", params: { botId, todos } });
    this.conversations.mainChanged(botId);
  }

  /** A new id with `prefix`, like the daemon's. */
  id(prefix: string): string {
    counter += 1;
    return `${prefix}_${String(counter).padStart(4, "0")}`;
  }

  /** The crew; archived ones only when `active` is false. */
  crew(crewId: CrewId, active = true): Crew {
    const crew = this.crews.get(crewId);
    if (!crew) {
      throw notFound(`crew ${crewId}`);
    }
    if (active && crew.archivedAt !== null) {
      throw conflict(`crew ${crewId} is archived`);
    }
    return crew;
  }

  /** The bot; archived ones only when `active` is false. */
  bot(botId: BotId, active = true): Bot {
    const bot = this.bots.get(botId);
    if (!bot) {
      throw notFound(`bot ${botId}`);
    }
    if (active && bot.archivedAt !== null) {
      throw conflict(`bot ${botId} is archived`);
    }
    return bot;
  }

  activeBots(crewId?: CrewId): Bot[] {
    return [...this.bots.values()].filter(
      (bot) => bot.archivedAt === null && (crewId === undefined || bot.crewId === crewId),
    );
  }

  /** The Recycle Bin takes `path`, or the app hears why it did not. */
  recycle(path: string): void {
    const error = this.recycleError;
    if (error === null) {
      this.recycled.push(path);
    }
    this.emit({ name: "folder.recycled", params: { path, error } });
  }

  changedCrew(crew: Crew): Crew {
    this.emit({ name: "crew.changed", params: crew });
    return crew;
  }

  changedBot(bot: Bot): Bot {
    this.emit({ name: "bot.changed", params: bot });
    return bot;
  }

  handle(name: string, crewId: CrewId, except?: BotId): string {
    const handle = slugify(name, "bot");
    const taken = this.activeBots(crewId).some((bot) => bot.handle === handle && bot.id !== except);
    if (taken) {
      throw invalid(`@${handle} is already used in this crew`);
    }
    return handle;
  }

  private readonly handlers: Handlers = {
    "session.hello": () => ({
      daemonVersion: this.system.daemonVersion,
      protocol: PROTOCOL_VERSION,
    }),
    "agents.setPath": ({ agent, path }) => {
      const check = {
        agent,
        version: path === "" ? null : "1.0.0",
        path: path === "" ? null : path,
      };
      this.system = {
        ...this.system,
        agentChecks: this.system.agentChecks.map((have) => (have.agent === agent ? check : have)),
      };
      return check;
    },
    "agents.models": () => [
      { id: "gemini-3.8-flash-low", name: "Gemini 3.8 Flash (Low)" },
      { id: "gemini-3.8-flash-high", name: "Gemini 3.8 Flash (High)" },
    ],
    "session.ping": () => null,
    "session.setLocale": ({ locale }) => {
      this.locale = locale;
      return null;
    },
    "system.status": () => this.system,
    "system.limits": () => ({ ...this.limits, agentsMax: this.settings.maxRunning }),
    "system.restart": () => {
      this.restarts += 1;
      return null;
    },
    "system.refresh": () => {
      this.refreshes += 1;
      return this.system;
    },
    "settings.get": () => this.settings,
    "settings.update": (change) => {
      this.settings = {
        startWithWindows: change.startWithWindows ?? this.settings.startWithWindows,
        keepAwake: change.keepAwake ?? this.settings.keepAwake,
        approvalWaitMinutes: change.approvalWaitMinutes ?? this.settings.approvalWaitMinutes,
        sleepAfterMinutes: change.sleepAfterMinutes ?? this.settings.sleepAfterMinutes,
        defaultAgent: change.defaultAgent ?? this.settings.defaultAgent,
        showExperimentalAgents:
          change.showExperimentalAgents ?? this.settings.showExperimentalAgents,
        makerBuildsWithoutAsking:
          change.makerBuildsWithoutAsking ?? this.settings.makerBuildsWithoutAsking,
        historyDays: change.historyDays ?? this.settings.historyDays,
        maxRunning: change.maxRunning ?? this.settings.maxRunning,
        updateClaude: change.updateClaude ?? this.settings.updateClaude,
      };
      if (change.showExperimentalAgents !== undefined) {
        this.system = {
          ...this.system,
          enabledAgents: change.showExperimentalAgents ? ["claude", "agy", "codex"] : ["claude"],
        };
      }
      return this.settings;
    },
    "archive.list": () => ({
      crews: [...this.crews.values()].filter((crew) => crew.archivedAt !== null),
      bots: [...this.bots.values()].filter((bot) => bot.archivedAt !== null),
    }),
    ...crewHandlers(this),
    ...crewLogoHandlers(this),
    ...mascotHandlers(this),
    ...crewOrderHandlers(this),
    ...mainAssistantHandlers(this),
    ...botHandlers(this),
    ...moveHandlers(this),
    ...catalogHandlers(this),
    ...this.chat.handlers(),
    ...this.allow.handlers(),
    ...this.crewAccess.handlers(),
    ...this.links.handlers(),
    ...this.desktop.handlers(),
    ...this.sites.handlers(),
    ...this.chrome.handlers(),
    ...this.skills.handlers(),
    ...this.plugins.handlers(),
    ...this.mcp.handlers(),
    ...this.logins.handlers(),
    ...this.conversation.handlers(),
    ...this.conversations.handlers(),
    ...this.files.handlers(),
    ...this.browser.handlers(),
    ...this.screens.handlers(),
    ...this.routines.handlers(),
    ...this.trackers.handlers(),
    ...this.posts.handlers(),
    ...this.questions.handlers(),
    ...this.cards.handlers(),
    ...this.keys.handlers(),
    ...this.changes.handlers(),
    ...this.reactions.handlers(),
    ...this.lesson.handlers(),
    ...this.maker.handlers(),
    ...this.imports.handlers(),
    ...usageHandlers(this),
    ...instructionsHandlers(this),
    ...this.versions.handlers(),
    ...this.memoryNotes.handlers(),
    ...this.models.handlers(),
    ...homeHandlers(this),
    ...backupHandlers(this),
    ...cloudHandlers(this),
    ...driveHandlers(this),
    ...autoBackupHandlers(this),
    ...mobileHandlers(this),
    ...deviceHandlers(this),
    ...uploadHandlers(this),
    ...searchHandlers(this),
    ...storageHandlers(this),
  };
}

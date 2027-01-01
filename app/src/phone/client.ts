// The phone's connection (spec 28.4): sealed messages both ways through the
// relay (`net/relay.ts`), and what the screen shows, in memory only.

import type {
  FromPhone,
  MessageReply,
  PhoneAgent,
  PhoneFileRef,
  PhoneRoutineDetail,
  PhoneTrackerAct,
  PostAct,
  ToPhone,
} from "../lib/protocol.gen";
import { type AgentChange, AgentTalk } from "./agentTalk";
import { Cards } from "./cards";
import { ConvoTalk, noConvos } from "./convos";
import { type Creation, creationMessage } from "./createTalk";
import { FileTalk, noFiles, takeFromServer } from "./files";
import { Handshake, noHello } from "./hello";
import { HomeTalk, noHome } from "./home";
import { MainTalk, noMain } from "./mainTalk";
import { Relay } from "./net/relay";
import { Sealed } from "./net/sealed";
import type { NoticeState } from "./notices";
import { type Outgoing, upload } from "./outgoing";
import type { AnswerHow, Deps, PhoneApi, PhoneState } from "./phoneApi";
import { phoneNotices, pushServer } from "./pushServer";
import { noRoutines, RoutinesTalk } from "./routinesTalk";
import { SearchTalk } from "./searchTalk";
import type { Session } from "./store";
import { noChats, Talk } from "./talk";
import { type Acted, type CardChoice, type ToolDetail, TurnTalk } from "./turnTalk";

export class PhoneClient implements PhoneApi {
  private state: PhoneState;
  private readonly listeners = new Set<() => void>();
  private readonly relay: Relay;
  private readonly sealed: Sealed;
  private readonly cards: Cards;
  private readonly talk: Talk;
  private readonly home: HomeTalk;
  private readonly main: MainTalk;
  private readonly handshake: Handshake;
  private readonly files: FileTalk;
  private readonly turns: TurnTalk;
  private readonly convos: ConvoTalk;
  private readonly agents: AgentTalk;
  private readonly routines: RoutinesTalk;
  private readonly searches: SearchTalk;
  private readonly notices: ReturnType<typeof phoneNotices>;

  constructor(
    session: Session,
    private readonly deps: Deps,
  ) {
    this.sealed = new Sealed(session, deps.store);
    this.state = {
      session: "ok",
      link: "connecting",
      computer: "unknown",
      loaded: false,
      approvals: [],
      questions: [],
      sending: [],
      ended: {},
      name: session.name,
      ...noChats,
      ...noConvos,
      ...noHome,
      ...noMain,
      ...noHello,
      ...noFiles,
      ...noRoutines,
      keptCloud: session.cloud ?? [],
    };
    this.relay = new Relay(deps, this.sealed, {
      connecting: () => this.set({ link: "connecting" }),
      keep: () => this.state.session === "ok",
      dropped: () => this.set({ link: "offline", computer: "unknown" }),
      ready: () => this.state.link === "online",
      frame: (frame) => this.onFrame(frame),
    });
    const set = (change: Partial<PhoneState>) => this.set(change);
    const send = (message: FromPhone) => this.relay.send(message);
    this.cards = new Cards(this.getState, set, send, deps.answerWait);
    this.home = new HomeTalk(this.getState, set, send);
    this.main = new MainTalk(this.getState, set, send);
    this.handshake = new Handshake(this.getState, set, send, deps.pinOn);
    this.talk = new Talk(this.getState, set, send, deps.seen, deps.sentWait, (file) =>
      upload(this.server(), file),
    );
    this.files = new FileTalk(this.getState, set, send, (file) =>
      takeFromServer(this.server(), file),
    );
    this.turns = new TurnTalk(send, () => this.state.convo ?? undefined);
    this.convos = new ConvoTalk(this.getState, set, send, (kind, message) =>
      this.turns.act(kind, message),
    );
    this.agents = new AgentTalk(send, (kind, message) => this.turns.act(kind, message));
    this.routines = new RoutinesTalk(
      this.getState,
      set,
      send,
      (kind, message, wait) => this.turns.act(kind, message, wait),
      (cloud) => this.sealed.keepCloud(cloud),
    );
    this.searches = new SearchTalk(send);
    this.notices = phoneNotices(deps.notices, () =>
      pushServer(this.deps.origin, this.deps.fetch, this.sealed.current.token),
    );
  }

  /** Where the files wait: this phone's server, with its token. */
  private server() {
    return { origin: this.deps.origin, fetch: this.deps.fetch, token: this.sealed.current.token };
  }

  getState = (): PhoneState => this.state;

  /** The session as it is now, counters and all (for locking it, spec 28.13). */
  snapshot = (): Session => this.sealed.current;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(change: Partial<PhoneState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) {
      listener();
    }
  }

  start(): void {
    this.relay.start();
  }

  stop(): void {
    this.files.dispose();
    this.turns.dispose();
    this.agents.dispose();
    this.routines.dispose();
    this.searches.dispose();
    this.relay.stop();
  }

  private async onFrame(frame: Record<string, unknown>): Promise<void> {
    switch (frame.t) {
      case "ready":
        this.relay.reset();
        // The server may have lost this phone's address for notices.
        void this.notices.keep();
        this.set({ link: "online", computer: frame.online === true ? "online" : "offline" });
        await this.askAll();
        break;
      case "presence":
        if (frame.device === this.sealed.current.peer) {
          const online = frame.online === true;
          this.set({ computer: online ? "online" : "offline" });
          if (online) {
            await this.askAll();
          }
        }
        break;
      case "msg": {
        const message = await this.sealed.open(frame);
        if (message) {
          this.apply(message);
        }
        break;
      }
      case "error":
        if (frame.reason === "unauthorized") {
          this.cut("revoked");
        }
        break;
      default:
    }
  }

  /** The computer can hear us (again): everything on screen is asked for. */
  private async askAll(): Promise<void> {
    await this.handshake.say(true);
    await this.relay.send({ t: "sync" });
    await this.talk.ask();
    const { convo, mainFor } = this.state;
    if (convo) {
      await this.convos.ask(convo.botId);
    }
    await this.home.ask();
    // The routines, once the tab has shown them.
    if (this.state.routinesLoaded) {
      await this.routines.ask();
    }
    // The main screen that was open asks again.
    if (mainFor) {
      await this.main.open(mainFor);
    }
  }

  private apply(message: ToPhone): void {
    if (this.handshake.handle(message)) {
      return;
    }
    const handled =
      this.cards.handle(message) ||
      this.talk.handle(message) ||
      this.convos.handle(message) ||
      this.main.handle(message) ||
      this.files.handle(message) ||
      this.turns.handle(message) ||
      this.agents.handle(message) ||
      this.routines.handle(message) ||
      this.searches.handle(message);
    if (!handled) {
      this.home.handle(message);
    }
  }

  answerApproval = (id: string, allow: boolean, note?: string, how?: AnswerHow) =>
    this.cards.answerApproval(id, allow, note, how);
  answerQuestion = (id: string, answer: string): Promise<boolean> =>
    this.cards.answerQuestion(id, answer);
  dismissQuestion = (id: string): Promise<boolean> => this.cards.dismissQuestion(id);
  meet = (botId: string, name: string): Promise<boolean> => this.cards.meet(botId, name);
  /** Opens a conversation of `botId`, its main one unless named, and asks for its list. */
  openChat = async (botId: string, conversationId?: string, at?: string): Promise<void> => {
    await this.talk.open(botId, conversationId, at);
    await this.convos.ask(botId);
  };
  closeChat = (): Promise<void> => {
    this.convos.forget();
    return this.talk.leave();
  };
  olderItems = (): Promise<void> => this.talk.older();
  write = (text: string, files?: Outgoing[], replyTo?: MessageReply): Promise<boolean> =>
    this.talk.write(text, files, replyTo);
  askHome = (): Promise<void> => this.home.ask();
  refresh = (): Promise<void> => this.askAll();
  /** The PIN went on or off: the computer hears it. */
  pinChanged = (): Promise<void> => this.handshake.say(false);
  runShortcut = (routineId: string): Promise<boolean> => this.home.run(routineId);
  openMain = (botId: string): Promise<void> => this.main.open(botId);
  trackerUpdates = (trackerId: string): Promise<void> => this.main.updatesOf(trackerId);
  actOnTracker = (trackerId: string, action: PhoneTrackerAct): Promise<boolean> =>
    this.main.actOnTracker(trackerId, action);
  actOnPost = (postId: string, action: PostAct): Promise<boolean> =>
    this.main.actOnPost(postId, action);
  olderPosts = (): Promise<void> => this.main.older();
  readPosts = (): Promise<void> => this.main.read();
  thumbOf = (file: PhoneFileRef): void => this.files.thumbOf(file);
  openFile = (file: PhoneFileRef): Promise<void> => this.files.open(file);
  shareFile = (file: PhoneFileRef): Promise<boolean> => this.files.share(file);
  toolDetail = (itemId: string): Promise<ToolDetail | null> => this.turns.toolDetail(itemId);
  stopAgent = (botId: string): Promise<Acted> => this.turns.stop(botId);
  react = (itemId: string, emoji: string | null): Promise<Acted> => this.turns.react(itemId, emoji);
  actOnCard = (itemId: string, version: number, choice: CardChoice): Promise<Acted> =>
    this.turns.actOnCard(itemId, version, choice);
  create = (what: Creation): Promise<Acted> =>
    this.turns.act(what.kind, (clientId) => creationMessage(what, clientId));
  newConversation = (botId: string): Promise<Acted> => this.convos.create(botId);
  renameConversation = (conversationId: string, title: string): Promise<Acted> =>
    this.convos.rename(conversationId, title);
  archiveConversation = (conversationId: string): Promise<Acted> =>
    this.convos.archive(conversationId);
  agentSettings = (botId: string): Promise<PhoneAgent | null> => this.agents.settings(botId);
  setAgent = (botId: string, change: AgentChange): Promise<Acted> => this.agents.set(botId, change);
  askRoutines = (): Promise<void> => this.routines.ask();
  routineDetail = (routineId: string): Promise<PhoneRoutineDetail | null> =>
    this.routines.detail(routineId);
  setRoutine = (routineId: string, enabled: boolean): Promise<Acted> =>
    this.routines.setEnabled(routineId, enabled);
  search = (query: string, before?: string) => this.searches.run(query, before);

  noticeState = (): Promise<NoticeState> => this.notices.state();
  turnOnNotices = (): Promise<NoticeState> => this.notices.on();
  turnOffNotices = (): Promise<NoticeState> => this.notices.off();

  private cut(session: "revoked" | "left"): void {
    this.stop();
    this.set({
      ...noFiles,
      session,
      link: "offline",
      computer: "unknown",
      approvals: [],
      questions: [],
      ...noChats,
      ...noConvos,
      ...noHome,
      ...noRoutines,
    });
  }

  disconnect = async (): Promise<void> => {
    const headers = { Authorization: `Bearer ${this.sealed.current.token}` };
    // The keys go either way; the computer drops the phone at its next look.
    await this.deps
      .fetch(`${this.deps.origin}/v1/logout`, { method: "POST", headers })
      .catch(() => {});
    await this.forget("left");
  };

  /** The phone was cut off from the other side: nothing here can work any more. */
  forget = async (session: "revoked" | "left" = "revoked"): Promise<void> => {
    this.cut(session);
    await this.deps.store.clear();
  };
}

// The phone's connection (spec 28.4): one WebSocket to the relay, the sealed
// messages both ways, and what the screen shows, which is in memory only.

import { currentLocale } from "../i18n";
import type {
  ApprovalCard,
  ApprovalStatus,
  FromPhone,
  PhoneTrackerAct,
  PostAct,
  QuestionCard,
  QuestionStatus,
  ToPhone,
} from "../lib/protocol.gen";
import { open, SealError, seal } from "./crypto";
import { type HomePart, HomeTalk, noHome } from "./home";
import { type MainPart, MainTalk, noMain } from "./mainTalk";
import {
  keepNotices,
  type NoticePlatform,
  type NoticeServer,
  type NoticeState,
  noticeState,
  turnOff,
  turnOn,
} from "./notices";
import { type Outgoing, upload } from "./outgoing";
import type { Session, SessionStore } from "./store";
import { type ChatPart, noChats, type SeenStore, Talk } from "./talk";

export type Ended = Exclude<ApprovalStatus, "pending"> | Exclude<QuestionStatus, "open">;

export interface PhoneState extends ChatPart, HomePart, MainPart {
  /** `revoked`: the server or the computer cut this phone off. `left`: the owner left from here. */
  session: "ok" | "revoked" | "left";
  link: "connecting" | "online" | "offline";
  /** Whether the computer is on, as the relay says. */
  computer: "unknown" | "online" | "offline";
  /** The first list from the computer arrived. */
  loaded: boolean;
  approvals: ApprovalCard[];
  questions: QuestionCard[];
  /** Answers on their way, by the id of what they answer. */
  sending: string[];
  /** How the last things that closed ended, for a word on screen. */
  ended: Record<string, Ended>;
  name: string;
}

/** What the screens use; the real client and the fake both are one. */
export interface PhoneApi {
  getState(): PhoneState;
  subscribe(listener: () => void): () => void;
  /** False when there is no connection to send it through. */
  answerApproval(id: string, allow: boolean, note?: string): Promise<boolean>;
  answerQuestion(id: string, answer: string): Promise<boolean>;
  dismissQuestion(id: string): Promise<boolean>;
  /** The name chosen in the main assistant's welcome (spec 49.2). */
  meet(botId: string, name: string): Promise<boolean>;
  /** Leaves from this side: the computer is told, and the keys go. */
  disconnect(): Promise<void>;
  /** Opens a conversation: its newest items come, and then what happens in it. */
  openChat(botId: string): Promise<void>;
  closeChat(): Promise<void>;
  olderItems(): Promise<void>;
  /** Writes to the open bot, with files if any. False if it could not even be sent. */
  write(text: string, files?: Outgoing[]): Promise<boolean>;
  /** Asks for the Home again: the shortcuts and the day so far (spec 28.15). */
  askHome(): Promise<void>;
  /** Runs one of the owner's shortcuts. False if it could not even be sent. */
  runShortcut(routineId: string): Promise<boolean>;
  /** Asks for what the main assistant follows and its news (spec 49.6). */
  openMain(botId: string): Promise<void>;
  /** Asks for the newest of what a followed thing's checks found. */
  trackerUpdates(trackerId: string): Promise<void>;
  /** False when it could not even be sent, or another act on it is on its way. */
  actOnTracker(trackerId: string, action: PhoneTrackerAct): Promise<boolean>;
  actOnPost(postId: string, action: PostAct): Promise<boolean>;
  olderPosts(): Promise<void>;
  /** Marks every news item of the main assistant as read. */
  readPosts(): Promise<void>;
  /** Notices when something waits (spec 28.8). */
  noticeState(): Promise<NoticeState>;
  turnOnNotices(): Promise<NoticeState>;
  turnOffNotices(): Promise<NoticeState>;
}

export interface Deps {
  /** The server's address, such as `https://cloud.example.org`. */
  origin: string;
  webSocket: typeof WebSocket;
  fetch: typeof fetch;
  store: SessionStore;
  /** How long to wait before trying again: 1 s, doubling to 30 s. */
  retry?: { min: number; max: number };
  /** How long an answer may be on its way before the button comes back. */
  answerWait?: number;
  /** The browser's push; without it, this phone gives no notices. */
  notices?: NoticePlatform;
  /** Where the last reply seen of each bot is kept. */
  seen?: SeenStore;
  /** How long a written message may wait to be taken. */
  sentWait?: number;
}

const text = new TextEncoder();
const decode = new TextDecoder();
const OPEN = 1;

function oldestFirst<T extends { createdAt: number }>(cards: T[]): T[] {
  return [...cards].sort((a, b) => a.createdAt - b.createdAt);
}

export class PhoneClient implements PhoneApi {
  private state: PhoneState;
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private stopped = false;
  private delay: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Frames and sends go one at a time, in order: the counters depend on it. */
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<unknown> = Promise.resolve();
  private saving: Promise<void> = Promise.resolve();
  private readonly talk: Talk;
  private readonly home: HomeTalk;
  private readonly main: MainTalk;

  constructor(
    private session: Session,
    private readonly deps: Deps,
  ) {
    this.delay = deps.retry?.min ?? 1000;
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
      ...noHome,
      ...noMain,
    };
    this.home = new HomeTalk(
      this.getState,
      (change) => this.set(change),
      (message) => this.send(message),
    );
    this.main = new MainTalk(
      this.getState,
      (change) => this.set(change),
      (message) => this.send(message),
    );
    this.talk = new Talk(
      this.getState,
      (change) => this.set(change),
      (message) => this.send(message),
      deps.seen,
      deps.sentWait,
      (file) =>
        upload(
          { origin: this.deps.origin, fetch: this.deps.fetch, token: this.session.token },
          file,
        ),
    );
  }

  getState = (): PhoneState => this.state;

  /** The session as it is now, counters and all (for locking it, spec 28.13). */
  snapshot = (): Session => this.session;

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
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.socket?.close();
    this.socket = null;
  }

  private url(): string {
    return `${this.deps.origin.replace(/^http/, "ws")}/v1/relay`;
  }

  private connect(): void {
    this.set({ link: "connecting" });
    const socket = new this.deps.webSocket(this.url());
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ t: "hello", token: this.session.token }));
    socket.onmessage = (event) => {
      const frame = String(event.data);
      this.inbox = this.inbox.then(() => this.onFrame(frame)).catch(() => {});
    };
    socket.onclose = () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      if (this.state.session !== "ok" || this.stopped) {
        return;
      }
      this.set({ link: "offline", computer: "unknown" });
      this.timer = setTimeout(() => this.connect(), this.delay);
      this.delay = Math.min(this.delay * 2, this.deps.retry?.max ?? 30000);
    };
  }

  private async onFrame(raw: string): Promise<void> {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(raw);
    } catch {
      return;
    }
    switch (frame.t) {
      case "ready":
        this.delay = this.deps.retry?.min ?? 1000;
        // The server may have lost this phone's address for notices.
        void this.keepNotices();
        this.set({ link: "online", computer: frame.online === true ? "online" : "offline" });
        await this.send({ t: "sync" });
        await this.talk.ask();
        await this.home.ask();
        await this.askMain();
        break;
      case "presence":
        if (frame.device === this.session.peer) {
          const online = frame.online === true;
          this.set({ computer: online ? "online" : "offline" });
          if (online) {
            await this.send({ t: "sync" });
            await this.talk.ask();
            await this.home.ask();
            await this.askMain();
          }
        }
        break;
      case "msg":
        await this.onMessage(frame);
        break;
      case "error":
        if (frame.reason === "unauthorized") {
          this.cut("revoked");
        }
        break;
      default:
    }
  }

  private async onMessage(frame: Record<string, unknown>): Promise<void> {
    if (typeof frame.body !== "string") {
      return;
    }
    let opened: { seq: number; plain: Uint8Array };
    try {
      opened = await open(
        this.session.keys.c2p,
        "computerToPhone",
        this.session.device,
        frame.body,
      );
    } catch (failure) {
      if (failure instanceof SealError) {
        return;
      }
      throw failure;
    }
    // The same message again, or an old one sent back.
    if (opened.seq !== frame.seq || opened.seq <= this.session.received) {
      return;
    }
    this.session = { ...this.session, received: opened.seq };
    await this.persist();
    let message: ToPhone;
    try {
      message = JSON.parse(decode.decode(opened.plain));
    } catch {
      return;
    }
    this.apply(message);
  }

  private apply(message: ToPhone): void {
    const { state } = this;
    switch (message.t) {
      case "snapshot":
        this.set({
          loaded: true,
          approvals: oldestFirst(message.approvals),
          questions: oldestFirst(message.questions),
        });
        break;
      case "approval.open":
        this.set({
          approvals: oldestFirst([
            ...state.approvals.filter((card) => card.approvalId !== message.card.approvalId),
            message.card,
          ]),
          sending: state.sending.filter((id) => id !== message.card.approvalId),
        });
        break;
      case "approval.closed":
        if (message.status !== "pending") {
          this.close(message.approvalId, message.status);
        }
        break;
      case "question.open":
        this.set({
          questions: oldestFirst([
            ...state.questions.filter((card) => card.questionId !== message.card.questionId),
            message.card,
          ]),
        });
        break;
      case "question.closed":
        if (message.status !== "open") {
          this.close(message.questionId, message.status);
        }
        break;
      default:
        if (!this.talk.handle(message) && !this.main.handle(message)) {
          this.home.handle(message);
        }
    }
  }

  openChat = (botId: string): Promise<void> => this.talk.open(botId);
  closeChat = (): Promise<void> => this.talk.leave();
  olderItems = (): Promise<void> => this.talk.older();
  write = (text: string, files?: Outgoing[]): Promise<boolean> => this.talk.write(text, files);
  askHome = (): Promise<void> => this.home.ask();
  runShortcut = (routineId: string): Promise<boolean> => this.home.run(routineId);
  openMain = (botId: string): Promise<void> => this.main.open(botId);
  trackerUpdates = (trackerId: string): Promise<void> => this.main.updatesOf(trackerId);
  actOnTracker = (trackerId: string, action: PhoneTrackerAct): Promise<boolean> =>
    this.main.actOnTracker(trackerId, action);
  actOnPost = (postId: string, action: PostAct): Promise<boolean> =>
    this.main.actOnPost(postId, action);
  olderPosts = (): Promise<void> => this.main.older();
  readPosts = (): Promise<void> => this.main.read();

  /** After a new connection, the main screen that was open asks again. */
  private async askMain(): Promise<void> {
    const { mainFor } = this.state;
    if (mainFor) {
      await this.main.open(mainFor);
    }
  }

  private close(id: string, status: Ended): void {
    const { state } = this;
    const ended = { ...state.ended, [id]: status };
    for (const old of Object.keys(ended).slice(0, -20)) {
      delete ended[old];
    }
    this.set({
      approvals: state.approvals.filter((card) => card.approvalId !== id),
      questions: state.questions.filter((card) => card.questionId !== id),
      sending: state.sending.filter((sending) => sending !== id),
      ended,
    });
  }

  private persist(): Promise<void> {
    const session = this.session;
    this.saving = this.saving.then(() => this.deps.store.save(session)).catch(() => {});
    return this.saving;
  }

  /** Seals and sends one message, after the ones before it. False if there is no connection. */
  private send(message: FromPhone): Promise<boolean> {
    const run = async (): Promise<boolean> => {
      const socket = this.socket;
      if (!socket || socket.readyState !== OPEN || this.state.link !== "online") {
        return false;
      }
      const seq = this.session.sent + 1;
      this.session = { ...this.session, sent: seq };
      // Saved before the message goes, so a counter is never used twice.
      await this.persist();
      const body = await seal(
        this.session.keys.p2c,
        "phoneToComputer",
        this.session.device,
        seq,
        text.encode(JSON.stringify(message)),
      );
      socket.send(JSON.stringify({ t: "msg", seq, body }));
      return true;
    };
    const sent = this.outbox.then(run, run);
    this.outbox = sent.catch(() => false);
    return sent;
  }

  private async answer(id: string, message: FromPhone): Promise<boolean> {
    this.set({ sending: [...this.state.sending.filter((other) => other !== id), id] });
    const sent = await this.send(message).catch(() => false);
    if (!sent) {
      this.set({ sending: this.state.sending.filter((other) => other !== id) });
      return false;
    }
    // If nothing comes back, the button returns and the owner may try again.
    setTimeout(
      () => this.set({ sending: this.state.sending.filter((other) => other !== id) }),
      this.deps.answerWait ?? 15000,
    );
    return true;
  }

  answerApproval = (id: string, allow: boolean, note?: string): Promise<boolean> => {
    const trimmed = note?.trim();
    return this.answer(id, {
      t: "approval.answer",
      approvalId: id,
      allow,
      ...(trimmed ? { note: trimmed } : {}),
    });
  };

  answerQuestion = (id: string, answer: string): Promise<boolean> =>
    this.answer(id, { t: "question.answer", questionId: id, answer });

  dismissQuestion = (id: string): Promise<boolean> =>
    this.answer(id, { t: "question.dismiss", questionId: id });

  meet = (botId: string, name: string): Promise<boolean> =>
    this.answer(botId, { t: "assistants.meet", botId, name, language: currentLocale() });

  private noticeServer(): NoticeServer {
    const call = (method: string, path: string, body?: unknown) =>
      this.deps.fetch(`${this.deps.origin}/v1/push/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.session.token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return {
      key: async () => {
        const answer = await call("GET", "key");
        return answer.ok ? (((await answer.json()) as { key?: string }).key ?? null) : null;
      },
      subscribe: async (endpoint) => (await call("POST", "subscribe", { endpoint })).ok,
      unsubscribe: async () => {
        await call("DELETE", "subscribe");
      },
    };
  }

  private async keepNotices(): Promise<void> {
    if (this.deps.notices) {
      await keepNotices(this.deps.notices, this.noticeServer()).catch(() => {});
    }
  }

  noticeState = async (): Promise<NoticeState> =>
    this.deps.notices
      ? noticeState(this.deps.notices, this.noticeServer()).catch(() => "unsupported")
      : "unsupported";

  turnOnNotices = async (): Promise<NoticeState> =>
    this.deps.notices
      ? turnOn(this.deps.notices, this.noticeServer()).catch(() => "off")
      : "unsupported";

  turnOffNotices = async (): Promise<NoticeState> =>
    this.deps.notices
      ? turnOff(this.deps.notices, this.noticeServer()).catch(() => "off")
      : "unsupported";

  private cut(session: "revoked" | "left"): void {
    this.stop();
    this.set({
      session,
      link: "offline",
      computer: "unknown",
      approvals: [],
      questions: [],
      ...noChats,
      ...noHome,
    });
  }

  disconnect = async (): Promise<void> => {
    try {
      await this.deps.fetch(`${this.deps.origin}/v1/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.session.token}` },
      });
    } catch {
      // The keys go either way; the computer drops the phone at its next look.
    }
    await this.forget("left");
  };

  /** The phone was cut off from the other side: nothing here can work any more. */
  forget = async (session: "revoked" | "left" = "revoked"): Promise<void> => {
    this.cut(session);
    await this.deps.store.clear();
  };
}

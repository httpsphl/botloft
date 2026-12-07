// The phone's connection (spec 28.4): one WebSocket to the relay, the sealed
// messages both ways, and what the screen shows, which is in memory only.

import type { FromPhone, PhoneTrackerAct, PostAct, ToPhone } from "../lib/protocol.gen";
import { Cards } from "./cards";
import { open, SealError, seal } from "./crypto";
import { Handshake, noHello } from "./hello";
import { HomeTalk, noHome } from "./home";
import { MainTalk, noMain } from "./mainTalk";
import type { NoticeState } from "./notices";
import { type Outgoing, upload } from "./outgoing";
import type { Deps, PhoneApi, PhoneState } from "./phoneApi";
import { phoneNotices, pushServer } from "./pushServer";
import type { Session } from "./store";
import { noChats, Talk } from "./talk";

const text = new TextEncoder();
const decode = new TextDecoder();
const OPEN = 1;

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
  private readonly cards: Cards;
  private readonly talk: Talk;
  private readonly home: HomeTalk;
  private readonly main: MainTalk;
  private readonly handshake: Handshake;
  private readonly notices: ReturnType<typeof phoneNotices>;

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
      ...noHello,
    };
    const set = (change: Partial<PhoneState>) => this.set(change);
    const send = (message: FromPhone) => this.send(message);
    this.cards = new Cards(this.getState, set, send, deps.answerWait);
    this.home = new HomeTalk(this.getState, set, send);
    this.main = new MainTalk(this.getState, set, send);
    this.handshake = new Handshake(this.getState, set, send, deps.pinOn);
    this.talk = new Talk(this.getState, set, send, deps.seen, deps.sentWait, (file) =>
      upload({ origin: this.deps.origin, fetch: this.deps.fetch, token: this.session.token }, file),
    );
    this.notices = phoneNotices(deps.notices, () =>
      pushServer(this.deps.origin, this.deps.fetch, this.session.token),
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
        void this.notices.keep();
        this.set({ link: "online", computer: frame.online === true ? "online" : "offline" });
        await this.askAll();
        break;
      case "presence":
        if (frame.device === this.session.peer) {
          const online = frame.online === true;
          this.set({ computer: online ? "online" : "offline" });
          if (online) {
            await this.askAll();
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

  /** The computer can hear us (again): everything on screen is asked for. */
  private async askAll(): Promise<void> {
    await this.handshake.say(true);
    await this.send({ t: "sync" });
    await this.talk.ask();
    await this.home.ask();
    // The main screen that was open asks again.
    const { mainFor } = this.state;
    if (mainFor) {
      await this.main.open(mainFor);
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
    if (this.handshake.handle(message)) {
      return;
    }
    if (!this.cards.handle(message) && !this.talk.handle(message) && !this.main.handle(message)) {
      this.home.handle(message);
    }
  }

  answerApproval = (id: string, allow: boolean, note?: string): Promise<boolean> =>
    this.cards.answerApproval(id, allow, note);
  answerQuestion = (id: string, answer: string): Promise<boolean> =>
    this.cards.answerQuestion(id, answer);
  dismissQuestion = (id: string): Promise<boolean> => this.cards.dismissQuestion(id);
  meet = (botId: string, name: string): Promise<boolean> => this.cards.meet(botId, name);
  openChat = (botId: string): Promise<void> => this.talk.open(botId);
  closeChat = (): Promise<void> => this.talk.leave();
  olderItems = (): Promise<void> => this.talk.older();
  write = (text: string, files?: Outgoing[]): Promise<boolean> => this.talk.write(text, files);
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

  noticeState = (): Promise<NoticeState> => this.notices.state();
  turnOnNotices = (): Promise<NoticeState> => this.notices.on();
  turnOffNotices = (): Promise<NoticeState> => this.notices.off();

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

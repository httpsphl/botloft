// A phone connection for the tests and the preview: the screens read its
// state and call its methods, and nothing leaves the page.

import type {
  ApprovalCard,
  FromPhone,
  PhoneTrackerAct,
  PostAct,
  QuestionCard,
  ToPhone,
} from "../lib/protocol.gen";
import { PAGE_CAPS } from "./hello";
import { HomeTalk, noHome } from "./home";
import { MainTalk, noMain } from "./mainTalk";
import type { NoticeState } from "./notices";
import { type Outgoing, UploadError } from "./outgoing";
import type { LockApi } from "./PinSettings";
import type { PhoneApi, PhoneState } from "./phoneApi";
import type { SeenStore } from "./seen";
import { noChats, Talk } from "./talk";

export class FakePhone implements PhoneApi {
  private state: PhoneState = {
    session: "ok",
    link: "online",
    computer: "online",
    loaded: true,
    approvals: [],
    questions: [],
    sending: [],
    ended: {},
    name: "Celular da Ana",
    ...noChats,
    ...noHome,
    ...noMain,
    computerApp: { version: "0.25.0", caps: [...PAGE_CAPS] },
  };
  /** What the screens asked of the computer, in order. */
  readonly asked: FromPhone[] = [];
  private readonly talk: Talk;

  constructor(seen?: SeenStore) {
    this.talk = new Talk(
      () => this.state,
      (change) => this.set(change),
      async (message) => {
        this.asked.push(message);
        return this.sendable;
      },
      seen,
      undefined,
      async (file) => {
        if (this.uploadFails) {
          throw new UploadError(this.uploadFails);
        }
        this.uploaded.push(file);
        return {
          id: `fil_fake${this.uploaded.length}`,
          key: "fake-key",
          name: file.name,
          mediaType: file.type,
          size: file.blob.size,
        };
      },
    );
  }
  private readonly home = new HomeTalk(
    () => this.state,
    (change) => this.set(change),
    async (message) => {
      this.asked.push(message);
      return this.sendable;
    },
  );
  private readonly main = new MainTalk(
    () => this.state,
    (change) => this.set(change),
    async (message) => {
      this.asked.push(message);
      return this.sendable;
    },
  );
  /** The files the screens left on the "server". */
  readonly uploaded: Outgoing[] = [];
  /** Why the next files fail to go up, for a test of the failure. */
  uploadFails: string | null = null;
  private readonly listeners = new Set<() => void>();
  /** How notices stand; the buttons change it as the browser would. */
  notices: NoticeState = "off";
  /** Whether an answer can be sent, for a test of the failure. */
  sendable = true;
  readonly calls: { method: string; args: unknown[] }[] = [];

  getState = (): PhoneState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Plays a change the computer or the connection makes. */
  set(change: Partial<PhoneState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) {
      listener();
    }
  }

  add(approval?: ApprovalCard, question?: QuestionCard): void {
    this.set({
      approvals: approval ? [...this.state.approvals, approval] : this.state.approvals,
      questions: question ? [...this.state.questions, question] : this.state.questions,
    });
  }

  private async answer(method: string, ...args: unknown[]): Promise<boolean> {
    this.calls.push({ method, args });
    return this.sendable;
  }

  answerApproval = (id: string, allow: boolean, note?: string) =>
    this.answer("answerApproval", id, allow, note);
  answerQuestion = (id: string, text: string) => this.answer("answerQuestion", id, text);
  dismissQuestion = (id: string) => this.answer("dismissQuestion", id);
  meet = (botId: string, name: string) => this.answer("meet", botId, name);
  noticeState = async (): Promise<NoticeState> => this.notices;
  turnOnNotices = async (): Promise<NoticeState> => {
    this.calls.push({ method: "turnOnNotices", args: [] });
    this.notices = this.notices === "off" ? "on" : this.notices;
    return this.notices;
  };
  turnOffNotices = async (): Promise<NoticeState> => {
    this.calls.push({ method: "turnOffNotices", args: [] });
    this.notices = this.notices === "on" ? "off" : this.notices;
    return this.notices;
  };
  /** Plays a message the computer sends about conversations or the Home. */
  receive(message: ToPhone): void {
    if (!this.talk.handle(message) && !this.main.handle(message)) {
      this.home.handle(message);
    }
  }

  openChat = (botId: string) => this.talk.open(botId);
  closeChat = () => this.talk.leave();
  olderItems = () => this.talk.older();
  write = (text: string, files?: Outgoing[]) => this.talk.write(text, files);
  askHome = () => this.home.ask();
  refresh = async () => {
    this.calls.push({ method: "refresh", args: [] });
  };
  runShortcut = (routineId: string) => this.home.run(routineId);
  openMain = (botId: string) => this.main.open(botId);
  trackerUpdates = (trackerId: string) => this.main.updatesOf(trackerId);
  actOnTracker = (trackerId: string, action: PhoneTrackerAct) =>
    this.main.actOnTracker(trackerId, action);
  actOnPost = (postId: string, action: PostAct) => this.main.actOnPost(postId, action);
  olderPosts = () => this.main.older();
  readPosts = () => this.main.read();
  disconnect = async () => {
    this.calls.push({ method: "disconnect", args: [] });
    this.set({ session: "left" });
  };
}

/** The page's lock, for the tests: it keeps the PIN it was given. */
export class FakeLock implements LockApi {
  state_: "off" | "on" | "old" = "off";
  pin: string | null = null;
  dismissed = false;
  readonly calls: string[] = [];

  state = async () => this.state_;
  setPin = async (pin: string) => {
    this.calls.push("setPin");
    this.pin = pin;
    this.state_ = "on";
  };
  removePin = async (pin: string) => {
    this.calls.push("removePin");
    if (pin !== this.pin) {
      return false;
    }
    this.pin = null;
    this.state_ = "off";
    return true;
  };
  nudgeDismissed = () => this.dismissed;
  dismissNudge = () => {
    this.calls.push("dismissNudge");
    this.dismissed = true;
  };
}

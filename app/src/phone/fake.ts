// A phone connection for the tests and the preview: the screens read its
// state and call its methods, and nothing leaves the page.

import type {
  ApprovalCard,
  FromPhone,
  MessageReply,
  PhoneFileRef,
  PhoneTrackerAct,
  PostAct,
  QuestionCard,
  ToPhone,
} from "../lib/protocol.gen";
import type { AgentChange } from "./agentTalk";
import { noConvos } from "./convos";
import type { Creation } from "./createTalk";
import { FakeAgents } from "./fakeAgents";
import { FakeCardAct } from "./fakeCardAct";
import { FakeConvos } from "./fakeConvos";
import { FakeCreate } from "./fakeCreate";
import { type ComputerFiles, servedFile } from "./fakeFileServe";
import { FakeRoutines } from "./fakeRoutineList";
import { FakeSearch } from "./fakeSearch";
import { type BlobUrls, FileTalk, noFiles } from "./files";
import { PAGE_CAPS } from "./hello";
import { HomeTalk, noHome } from "./home";
import { MainTalk, noMain } from "./mainTalk";
import type { NoticeState } from "./notices";
import { type Outgoing, UploadError } from "./outgoing";
import type { AnswerHow, PhoneApi, PhoneState } from "./phoneApi";
import { noRoutines } from "./routinesTalk";
import type { SeenStore } from "./seen";
import { noChats, Talk } from "./talk";
import type { Acted, CardChoice, ToolDetail } from "./turnTalk";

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
    ...noConvos,
    ...noHome,
    ...noMain,
    ...noFiles,
    ...noRoutines,
    computerApp: { version: "0.25.0", caps: [...PAGE_CAPS] },
  };
  /** What the screens asked of the computer, in order. */
  readonly asked: FromPhone[] = [];
  private readonly talk: Talk;
  /** The made-up computer's agent settings (spec 28.16). */
  readonly agents = new FakeAgents(
    () => this.state,
    (message) => this.receive(message),
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /** The made-up computer's answers on cards (spec 8.11). */
  readonly cards = new FakeCardAct(
    () => this.state,
    (message) => this.receive(message),
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /** It makes agents and routines (spec 28.19). */
  readonly making = new FakeCreate(
    (message) => this.receive(message),
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /** The made-up computer's routines (spec 28.17). */
  readonly routines = new FakeRoutines(
    () => this.state,
    (change) => this.set(change),
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /** The made-up computer's search (spec 28.18). */
  readonly searches = new FakeSearch(
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /** The made-up computer's conversations of each agent (spec 40). */
  readonly convos = new FakeConvos(
    () => this.state,
    (change) => this.set(change),
    (method, args) => this.calls.push({ method, args }),
    () => this.sendable,
  );
  /**
   * The files on the made-up computer, by `fileKey`: asked for, they come at
   * once. One that is not here waits for a test to answer it.
   */
  readonly computerFiles: ComputerFiles = {};
  /** The addresses of opened files: names in a test, real ones in the preview. */
  fileUrls: BlobUrls = { make: (blob) => `blob:fake/${blob.size}`, drop: () => {} };
  private readonly files = new FileTalk(
    () => this.state,
    (change) => this.set(change),
    async (message) => {
      this.asked.push(message);
      if (this.sendable && message.t === "file.get") {
        this.serveFile(message.req, message.file, message.thumb === true);
      }
      return this.sendable;
    },
    async (file) => this.computerFiles[file.id]?.blob ?? new Blob([file.name]),
    { make: (blob) => this.fileUrls.make(blob), drop: (url) => this.fileUrls.drop(url) },
  );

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
  /** What the made-up computer answers to `tool.detail`, by item id. */
  readonly toolDetails: Record<string, ToolDetail> = {};
  /** What it answers to Stop. */
  stopAnswer: Acted = { ok: true };
  /** What it answers to a reaction; one it takes comes back as the computer's. */
  reactAnswer: Acted = { ok: true };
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

  answerApproval = (id: string, allow: boolean, note?: string, how?: AnswerHow) =>
    this.answer("answerApproval", id, allow, note, ...(how ? [how] : []));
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
    const handled =
      this.talk.handle(message) ||
      this.convos.handle(message) ||
      this.main.handle(message) ||
      this.files.handle(message) ||
      this.routines.handle(message);
    if (!handled) {
      this.home.handle(message);
    }
  }

  /** The made-up computer answers `file.get` for the files it has. */
  private serveFile(req: number, file: PhoneFileRef, thumb: boolean): void {
    const answer = servedFile(this.computerFiles, req, file, thumb);
    if (answer) {
      setTimeout(() => this.receive(answer), 0);
    }
  }

  openChat = async (botId: string, conversationId?: string, at?: string) => {
    await this.talk.open(botId, conversationId, at);
    this.convos.listFor(botId);
  };
  closeChat = () => {
    this.set({ convos: null });
    return this.talk.leave();
  };
  newConversation = (botId: string) => this.convos.create(botId);
  renameConversation = (id: string, title: string) => this.convos.rename(id, title);
  archiveConversation = (id: string) => this.convos.archive(id);
  olderItems = () => this.talk.older();
  write = (text: string, files?: Outgoing[], replyTo?: MessageReply) =>
    this.talk.write(text, files, replyTo);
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
  thumbOf = (file: PhoneFileRef) => this.files.thumbOf(file);
  openFile = (file: PhoneFileRef) => this.files.open(file);
  shareFile = (file: PhoneFileRef) => this.answer("shareFile", file);
  toolDetail = async (itemId: string): Promise<ToolDetail | null> => {
    this.calls.push({ method: "toolDetail", args: [itemId] });
    return this.sendable ? (this.toolDetails[itemId] ?? null) : null;
  };
  react = async (itemId: string, emoji: string | null): Promise<Acted> => {
    this.calls.push({ method: "react", args: [itemId, emoji] });
    const botId = this.state.convo?.botId;
    if (!this.sendable || !botId) {
      return { ok: false, reason: "offline" };
    }
    if (this.reactAnswer.ok) {
      this.receive({ t: "reaction", botId, itemId, emoji });
    }
    return this.reactAnswer;
  };
  create = (what: Creation) => this.making.create(what);
  actOnCard = (itemId: string, version: number, choice: CardChoice) =>
    this.cards.act(itemId, version, choice);
  agentSettings = (botId: string) => this.agents.settings(botId);
  setAgent = (botId: string, change: AgentChange) => this.agents.set(botId, change);
  askRoutines = () => this.routines.ask();
  routineDetail = (routineId: string) => this.routines.detail(routineId);
  setRoutine = (routineId: string, enabled: boolean) =>
    this.routines.setEnabled(routineId, enabled);
  search = (query: string, before?: string) => this.searches.run(query, before);
  stopAgent = async (botId: string): Promise<Acted> => {
    this.calls.push({ method: "stopAgent", args: [botId] });
    return this.sendable ? this.stopAnswer : { ok: false, reason: "offline" };
  };
  disconnect = async () => {
    this.calls.push({ method: "disconnect", args: [] });
    this.set({ session: "left" });
  };
}

export { FakeLock } from "./fakeLock";

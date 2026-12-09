// What the phone's screens see and call (spec 28.7): the state, in memory
// only, and the interface that the real client and the fake both are.

import type {
  ApprovalCard,
  ApprovalStatus,
  MessageReply,
  PhoneAgent,
  PhoneFileRef,
  PhoneRoutineDetail,
  PhoneTrackerAct,
  PostAct,
  QuestionCard,
  QuestionStatus,
} from "../lib/protocol.gen";
import type { AgentChange } from "./agentTalk";
import type { ConvoPart } from "./convos";
import type { Creation } from "./createTalk";
import type { FilesPart } from "./files";
import type { HelloPart } from "./hello";
import type { HomePart } from "./home";
import type { MainPart } from "./mainTalk";
import type { NoticePlatform, NoticeState } from "./notices";
import type { Outgoing } from "./outgoing";
import type { RoutinesPart } from "./routinesTalk";
import type { Found } from "./searchTalk";
import type { SeenStore } from "./seen";
import type { SessionStore } from "./store";
import type { ChatPart } from "./talk";
import type { Acted, CardChoice, ToolDetail } from "./turnTalk";

/** With the powers of a PIN (spec 28.5): for good, or only for the agent's turn. */
export interface AnswerHow {
  always?: boolean;
  once?: boolean;
}

export type Ended = Exclude<ApprovalStatus, "pending"> | Exclude<QuestionStatus, "open">;

export interface PhoneState
  extends ChatPart,
    ConvoPart,
    HomePart,
    MainPart,
    HelloPart,
    FilesPart,
    RoutinesPart {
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
  answerApproval(id: string, allow: boolean, note?: string, how?: AnswerHow): Promise<boolean>;
  answerQuestion(id: string, answer: string): Promise<boolean>;
  dismissQuestion(id: string): Promise<boolean>;
  /** The name chosen in the main assistant's welcome (spec 49.2). */
  meet(botId: string, name: string): Promise<boolean>;
  /** Leaves from this side: the computer is told, and the keys go. */
  disconnect(): Promise<void>;
  /**
   * Opens a conversation of `botId`, its main one unless named (spec 40):
   * its newest items come, and then what happens in it. With `at`, a
   * search's hit, it opens from there (spec 28.18).
   */
  openChat(botId: string, conversationId?: string, at?: string): Promise<void>;
  closeChat(): Promise<void>;
  olderItems(): Promise<void>;
  /**
   * Writes to the open bot, with files if any, and what in the chat it
   * answers (spec 9.3). False if it could not even be sent.
   */
  write(text: string, files?: Outgoing[], replyTo?: MessageReply): Promise<boolean>;
  /** Asks for the Home again: the shortcuts and the day so far (spec 28.15). */
  askHome(): Promise<void>;
  /** Asks the computer for everything on screen again (the page pulled down). */
  refresh(): Promise<void>;
  /**
   * Runs a routine now: a shortcut, or any routine of the Routines tab but
   * an agent's wait (spec 28.17). False if it could not even be sent.
   */
  runShortcut(routineId: string): Promise<boolean>;
  /** Asks for the owner's routines (spec 28.17). */
  askRoutines(): Promise<void>;
  /** What a routine asks and its last runs; `null` when they did not come. */
  routineDetail(routineId: string): Promise<PhoneRoutineDetail | null>;
  /** Turns a routine on or off. */
  setRoutine(routineId: string, enabled: boolean): Promise<Acted>;
  /** A page of the chats' items with every word (spec 28.18); `null` when no answer came. */
  search(query: string, before?: string): Promise<Found | null>;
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
  /** Asks for a file's small picture, once (spec 28.14). */
  thumbOf(file: PhoneFileRef): void;
  /** Asks for the file itself; it opens here, in memory only. */
  openFile(file: PhoneFileRef): Promise<void>;
  /** Hands an open file to another app of the phone. False if it cannot. */
  shareFile(file: PhoneFileRef): Promise<boolean>;
  /** A tool call's input and what it gave back (spec 28.12); `null` if they did not come. */
  toolDetail(itemId: string): Promise<ToolDetail | null>;
  /** Stops what the agent is doing, as the computer's Stop does (spec 9.2). */
  stopAgent(botId: string): Promise<Acted>;
  /** The owner's reaction on a reply of the open bot (spec 8.9); `null` takes it off. */
  react(itemId: string, emoji: string | null): Promise<Acted>;
  /** Presses a button of a card in the open chat, or sends its form (spec 8.11). */
  actOnCard(itemId: string, version: number, choice: CardChoice): Promise<Acted>;
  /** Makes an agent or a routine, with the PIN's powers (spec 28.19). */
  create(what: Creation): Promise<Acted>;
  /** A new conversation of the agent (spec 40); `conversationId` says which. */
  newConversation(botId: string): Promise<Acted>;
  renameConversation(conversationId: string, title: string): Promise<Acted>;
  archiveConversation(conversationId: string): Promise<Acted>;
  /** An agent's settings (spec 28.16); `null` when they did not come. */
  agentSettings(botId: string): Promise<PhoneAgent | null>;
  /** One change of an agent's settings: pause, model or effort. */
  setAgent(botId: string, change: AgentChange): Promise<Acted>;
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
  /** Whether this phone's PIN is on, for the computer (spec 28.3). */
  pinOn?: () => Promise<boolean>;
}

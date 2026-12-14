// What the tests of a conversation saved as Markdown share (spec 40.9).

import { en } from "../../i18n/en";
import type { ChatBody, ChatItem, Message, Question } from "../../lib/protocol.gen";
import { conversationMarkdown, type ExportContext } from "./exportMarkdown";

export const START = new Date(2026, 11, 3, 9, 12).getTime();
export const NOW = new Date(2026, 11, 14, 19, 2).getTime();
export const SECRET = "sk-live-do-not-keep";

let next = 0;

/** A chat item a minute after the one before. */
export function item(body: ChatBody): ChatItem {
  next += 1;
  const at = START + next * 60_000;
  return {
    id: `cht_${String(next).padStart(4, "0")}`,
    botId: "bot_scout",
    conversationId: "cnv_trip",
    body,
    createdAt: at,
    updatedAt: at,
  };
}

export function message(changes: Partial<Message>): Message {
  return {
    id: "msg_1",
    crewId: "crw_ops",
    fromKind: "owner",
    fromBotId: null,
    toBotId: "bot_scout",
    kind: "note",
    body: "",
    taskId: null,
    routineId: null,
    questionId: null,
    attachments: [],
    replyTo: null,
    createdAt: START,
    ...changes,
  };
}

export function question(changes: Partial<Question>): Question {
  return {
    id: "qst_1",
    crewId: "crw_ops",
    botId: "bot_scout",
    kind: "question",
    text: "Direct flight?",
    options: ["Yes", "No"],
    status: "answered",
    answer: "Yes",
    createdAt: START,
    answeredAt: START,
    ...changes,
  };
}

export const context: ExportContext = {
  agent: "Scout",
  title: "Trip plans",
  botName: (id) => (id === "bot_atlas" ? "Atlas" : undefined),
  routineName: (id) => (id === "rtn_daily" ? "Daily prices" : undefined),
  words: en,
  now: NOW,
  forgets: false,
};

export const markdown = (items: ChatItem[], changes: Partial<ExportContext> = {}) =>
  conversationMarkdown(items, { ...context, ...changes });

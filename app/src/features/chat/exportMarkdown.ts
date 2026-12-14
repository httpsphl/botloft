// A conversation as a Markdown file (spec 40.9): who said what and when, in
// order, the text exactly as written. Tool calls, their output, permission
// requests that are not plans and turns are left out: they are long and can
// hold keys and file contents.

import type { Messages } from "../../i18n";
import { stamp } from "../../lib/format";
import type {
  ApprovalItem,
  BotId,
  CardItem,
  ChatItem,
  Message,
  Question,
  RoutineId,
} from "../../lib/protocol.gen";
import { blocksMarkdown } from "./exportBlocks";
import { noticeText } from "./noticeText";
import { PLAN_TOOL, planText } from "./PlanCard";
import { START_PLAN_TOOL, startPlanOf } from "./StartPlanCard";
import { isSharedFiles, sharedFiles } from "./shared";

export interface ExportContext {
  /** The agent's name. */
  agent: string;
  /** The conversation's title as the app shows it. */
  title: string;
  /** Another agent's name; undefined once it is gone. */
  botName(id: BotId): string | undefined;
  routineName(id: RoutineId): string | undefined;
  words: Messages;
  /** When the file is made, Unix ms. */
  now: number;
  /** Botloft may have let old items go (spec 12.1), or the app does not know. */
  forgets: boolean;
}

/** One entry of the file: its heading and the parts under it. */
interface Entry {
  who: string;
  at: number;
  parts: string[];
}

/** What the owner's answer to a question or a card is already part of. */
interface Answered {
  questions: Set<string>;
  /** The owner's messages a card shows as its answer, by item id. */
  cardAnswers: Set<string>;
}

function answeredIn(items: ChatItem[]): Answered {
  const questions = new Set<string>();
  // A card keeps only the answer to its latest version: that one message.
  const cardText = new Map<string, string>();
  for (const item of items) {
    if (item.body.kind === "question") {
      questions.add(item.body.question.id);
    } else if (item.body.kind === "card" && item.body.answer !== null) {
      cardText.set(item.id, item.body.answer.text);
    }
  }
  const latest = new Map<string, string>();
  for (const item of items) {
    if (item.body.kind !== "inbound") {
      continue;
    }
    const { message } = item.body;
    const card = message.replyTo?.itemId;
    if (message.fromKind === "owner" && card && cardText.get(card) === message.body) {
      latest.set(card, item.id);
    }
  }
  return { questions, cardAnswers: new Set(latest.values()) };
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * `text` with a code block it leaves open closed at its end, so one cut-short
 * block does not swallow the rest of the file.
 */
export function closeFences(text: string): string {
  let open: string | null = null;
  for (const line of text.split("\n")) {
    const found = FENCE.exec(line);
    if (!found) {
      continue;
    }
    const [, fence = "", rest = ""] = found;
    if (open === null) {
      // A backtick fence's info string has no backticks (CommonMark 4.5).
      if (!(fence.startsWith("`") && rest.includes("`"))) {
        open = fence;
      }
    } else if (fence[0] === open[0] && fence.length >= open.length && rest.trim() === "") {
      open = null;
    }
  }
  return open === null ? text : `${text}\n${open}`;
}

function inbound(message: Message, at: number, ctx: ExportContext): Entry {
  const w = ctx.words;
  const c = w.conversations;
  let who: string;
  if (message.kind === "routine") {
    const name = message.routineId ? ctx.routineName(message.routineId) : undefined;
    who = name ? c.exportRoutine(name) : c.exportSomeRoutine;
  } else if (message.fromKind === "owner") {
    who = c.exportYou;
  } else if (message.fromKind === "system") {
    who = "Botloft";
  } else {
    who = (message.fromBotId && ctx.botName(message.fromBotId)) || w.chat.inbound.goneBot;
  }
  const parts: string[] = [];
  if (message.replyTo) {
    parts.push(`> ${c.exportReplyTo}: "${message.replyTo.text}"`);
  }
  if (message.body) {
    parts.push(message.body);
  }
  if (message.attachments.length > 0) {
    const names = message.attachments.map((file) => file.name).join(", ");
    parts.push(`${c.exportAttachments}: ${names}`);
  }
  return { who, at, parts };
}

function question(asked: Question, at: number, ctx: ExportContext): Entry {
  const c = ctx.words.conversations;
  const note = asked.kind === "note";
  const parts = [asked.text];
  if (asked.options.length > 0) {
    parts.push(asked.options.map((option) => `- ${option}`).join("\n"));
  }
  if (!note) {
    parts.push(
      asked.status === "answered"
        ? `**${c.exportAnswer}:** ${asked.answer ?? ""}`
        : asked.status === "dismissed"
          ? c.exportDismissed
          : c.exportUnanswered,
    );
  }
  return { who: note ? c.exportNote(ctx.agent) : c.exportAsked(ctx.agent), at, parts };
}

/** A plan the agent asked to go ahead with; null for any other request. */
function plan(approval: ApprovalItem, at: number, ctx: ExportContext): Entry | null {
  const c = ctx.words.conversations;
  let parts: string[];
  if (approval.toolName === PLAN_TOOL) {
    // The chat shows an input it cannot read as it came; the file leaves it out.
    const text = planText(approval.input);
    if (text === approval.input) {
      return null;
    }
    parts = [text];
  } else if (approval.toolName === START_PLAN_TOOL) {
    const shown = startPlanOf(approval.input);
    if (!shown) {
      return null;
    }
    const steps = shown.steps.map((step, index) => `${index + 1}. ${step}`);
    parts = [shown.summary, steps.join("\n")];
  } else {
    return null;
  }
  parts.push(`_${c.exportPlanState[approval.status]}_`);
  return { who: c.exportPlan(ctx.agent), at, parts };
}

function card(shown: CardItem, at: number, ctx: ExportContext): Entry {
  const w = ctx.words;
  const c = w.conversations;
  const parts: string[] = [];
  if (shown.document) {
    parts.push(`(${w.documents.kinds[shown.document.kind]}) ${shown.document.summary}`);
  }
  parts.push(...blocksMarkdown(shown.blocks, c));
  if (shown.answer) {
    parts.push(`**${c.exportAnswer}:** ${shown.answer.text}`);
  }
  const who = shown.document ? c.exportDocument(shown.title) : c.exportCard(shown.title);
  return { who, at, parts };
}

/** The entry for one item; null for what the file leaves out. */
function entry(item: ChatItem, answered: Answered, ctx: ExportContext): Entry | null {
  const { body, createdAt: at } = item;
  const c = ctx.words.conversations;
  switch (body.kind) {
    case "inbound": {
      const { message } = body;
      // The owner's answer shows under the question or the card it answers.
      const isAnswer =
        (message.fromKind === "owner" &&
          message.questionId !== null &&
          answered.questions.has(message.questionId)) ||
        answered.cardAnswers.has(item.id);
      return isAnswer ? null : inbound(message, at, ctx);
    }
    case "reply":
      return { who: ctx.agent, at, parts: [body.text] };
    case "tool": {
      if (!isSharedFiles(item)) {
        return null;
      }
      const names = sharedFiles(body)
        .map((file) => file.name)
        .join(", ");
      return { who: c.exportShared(ctx.agent, names), at, parts: [] };
    }
    case "approval":
      return plan(body, at, ctx);
    case "question":
      return question(body.question, at, ctx);
    case "card":
      return card(body, at, ctx);
    case "key_request":
      return {
        who: c.exportKey(ctx.agent, body.name),
        at,
        parts: [body.why, `_${c.exportKeyState[body.status]}_`],
      };
    case "notice":
      // Only what the owner would want kept: a warning or a failure.
      if (body.level === "info" || body.code === "welcome") {
        return null;
      }
      return { who: "Botloft", at, parts: [noticeText(body, ctx.words.chat.notice)] };
    case "turn":
      return null;
  }
}

function header(items: ChatItem[], ctx: ExportContext): string[] {
  const c = ctx.words.conversations;
  const first = items[0];
  const last = items[items.length - 1];
  const when =
    first && last
      ? c.exportPeriod(stamp(first.createdAt), stamp(last.createdAt), stamp(ctx.now))
      : c.exportAt(stamp(ctx.now));
  const about = [when, c.exportScope(ctx.agent), ...(ctx.forgets ? [c.exportKept] : [])];
  return [`# ${ctx.agent} — ${ctx.title}`, about.join("\n"), "---"];
}

/** The whole file; `items` oldest first. */
export function conversationMarkdown(items: ChatItem[], ctx: ExportContext): string {
  const answered = answeredIn(items);
  const entries = items.flatMap((item) => {
    const found = entry(item, answered, ctx);
    return found ? [found] : [];
  });
  const body =
    entries.length === 0
      ? [ctx.words.conversations.exportEmpty]
      : entries.map(({ who, at, parts }) => {
          const kept = parts.filter((part) => part !== "").map((part) => closeFences(part));
          return [`### ${who} · ${stamp(at)}`, ...kept].join("\n\n");
        });
  return `${[...header(items, ctx), ...body].join("\n\n")}\n`;
}

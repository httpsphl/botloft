// The choices an agent left at the end of a reply ("1. … 2. … Which one?"),
// for the chat to show them as buttons (spec 23.6). Agents ask with a card
// (`ask_owner`); this is for the times one writes the choices instead.

import { plainText } from "../../lib/plainText";
import { areSteps, asksToPick, asksWhich, asksYesNo, offersAnother } from "./askedChoice";
import { asks } from "./asks";

/** "1. text", "- b) text", "**2.** text". */
const ITEM = /^\s{0,3}(?:[-*+]\s+)?\*{0,2}(?:\d{1,2}|[A-Ea-e])[.)]\*{0,2}\s+(\S.*)$/;
/** "Option A: text", in the app's three languages. */
const NAMED =
  /^\s{0,3}(?:[-*+]\s+)?\*{0,2}(?:op[çc][ãa]o|option|opci[óo]n)\s+(?:\d|[A-E])\*{0,2}\s*[:.)–—-]\*{0,2}\s+(\S.*)$/i;
const BOLD = /\*\*(.+?)\*\*/g;
const QUOTED = /["“«](.+?)["”»]/g;
/** Between two choices of a sentence, at most this many characters. */
const BETWEEN_MAX = 60;
/** Longest choice inside a sentence. */
const NAME_MAX = 60;
const MIN = 2;
const MAX = 5;
/** The most that may come after the list, in characters. */
const AFTER_MAX = 240;
const CHOICE_MAX = 200;

interface List {
  items: string[];
  start: number;
  end: number;
}

/** The last numbered list of `lines`, outside code. */
function lastList(lines: string[]): List | null {
  let last: List | null = null;
  let open: List | null = null;
  let code = false;
  lines.forEach((line, at) => {
    if (/^\s*(```|~~~)/.test(line)) {
      code = !code;
      open = null;
      return;
    }
    const item = code ? null : ((ITEM.exec(line) ?? NAMED.exec(line))?.[1] ?? null);
    if (item !== null) {
      open ??= { items: [], start: at, end: at };
      open.items.push(item);
      open.end = at;
      last = open;
    } else if (open && /^\s{2,}\S/.test(line)) {
      // More of the same item.
      open.items.push(`${open.items.pop() ?? ""} ${line.trim()}`);
      open.end = at;
    } else if (line.trim() !== "") {
      open = null;
    }
  });
  return last;
}

/** The last sentence of `text`, with its marks: "Done. ¿Quieres que...?" */
function lastSentence(text: string): string {
  const line = text.trimEnd().split(/\r?\n/).at(-1) ?? "";
  return line.split(/(?<=[.!:?])\s+/).at(-1) ?? "";
}

/** "Do I call him **sir** or **you**?": what it set in bold or quotes. */
function inlineChoices(text: string): string[] {
  const question = lastSentence(text);
  if (!asks(question) || !offersAnother(question, question)) {
    return [];
  }
  const spans = [...question.matchAll(question.includes("**") ? BOLD : QUOTED)];
  const choices = spans.map((span) =>
    plainText(span[1] ?? "")
      .trim()
      .replace(/^["“'«]+|["”'»]+$/g, ""),
  );
  // Between them only commas and small words, and an "or" before the last.
  const gaps = spans.slice(1).map((span, at) => {
    const before = spans[at];
    return before ? question.slice(before.index + before[0].length, span.index) : "";
  });
  const listed = gaps.every((gap, at) =>
    gap.length <= BETWEEN_MAX && at === gaps.length - 1
      ? offersAnother(gap, question)
      : gap.includes(","),
  );
  const fit =
    choices.length >= MIN &&
    choices.length <= MAX &&
    listed &&
    choices.every((choice) => choice !== "" && choice.length <= NAME_MAX);
  return fit ? choices : [];
}

/** The choices `text` ends with, ready to send; none when it asks no choice. */
export function replyChoices(text: string): string[] {
  const listed = listedChoices(text);
  return listed.length > 0 ? listed : inlineChoices(text);
}

function listedChoices(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const list = lastList(lines);
  if (!list || list.items.length < MIN || list.items.length > MAX) {
    return [];
  }
  const after = lines
    .slice(list.end + 1)
    .join("\n")
    .trim();
  const before =
    lines
      .slice(0, list.start)
      .filter((line) => line.trim() !== "")
      .at(-1) ?? "";
  const last = (words: string) => plainText(lastSentence(words));
  const picks = asks(after)
    ? asksToPick(last(after))
    : asksToPick(last(before)) || (asks(before) && asksWhich(last(before)));
  if (!picks || after.length > AFTER_MAX) {
    return [];
  }
  const choices = list.items.map((item) => plainText(item).trim());
  const fit = choices.every(
    // A list of questions is not a list of answers.
    (choice) => choice !== "" && choice.length <= CHOICE_MAX && !asks(choice),
  );
  return fit && !areSteps(choices) && new Set(choices).size === choices.length ? choices : [];
}

/** Whether `text` ends with a question a yes or a no answers. */
export function asksYesOrNo(text: string): boolean {
  return asks(text) && asksYesNo(plainText(lastSentence(text)));
}

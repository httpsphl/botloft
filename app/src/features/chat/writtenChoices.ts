// The choices an agent left at the end of a reply ("1. … 2. … Which one?"),
// for the chat to show them as buttons (spec 23.6). Agents ask with a card
// (`ask_owner`); this is for the times one writes the choices instead.

import { plainText } from "../../lib/plainText";
import { asks } from "./asks";

/** "1. text", "- b) text", "**2.** text". */
const ITEM = /^\s{0,3}(?:[-*+]\s+)?\*{0,2}(?:\d{1,2}|[A-Ea-e])[.)]\*{0,2}\s+(\S.*)$/;
/** "Option A: text", in the app's three languages. */
const NAMED =
  /^\s{0,3}(?:[-*+]\s+)?\*{0,2}(?:op[çc][ãa]o|option|opci[óo]n)\s+(?:\d|[A-E])\*{0,2}\s*[:.)–—-]\*{0,2}\s+(\S.*)$/i;
/** A question that asks to pick one, in the app's three languages. */
const PICKS = [
  /\b(?:qual|quais|which|cu[áa]l|cu[áa]les)\b.*(?:prefer|prefier|escolh|op[çc]|option|gost|del[ae]s|dess[ae]s|dest[ae]s|seguir|one\b|choose|pick|like|want|elig|eleg|elij|escog|gust|est[ao]s|es[ao]s)/i,
  /\b(?:escolh\w*|choose|pick|elige|elij\w*|elegir|escog\w*)\b/i,
  /\b[1-9A-E]\s*(?:,|ou|or|o)\s*[1-9A-E]\b/,
];
/** The start of a question a yes or a no answers. */
const YES_NO =
  /^(?:quer|deseja|gostaria|posso|podemos|devo|confirma|autoriza|tudo bem|shall|should|can|may|do you want|would you like|want me|is it ok|quieres|deseas|puedo|podemos|debo|confirmas|autorizas)\b/i;
/** Another way out in the question: "... or do you prefer ...?". */
const EITHER = /\s(?:ou|or|o)\s/i;
const EITHER_BETWEEN = /^[^.?!]{0,40}\s(?:ou|or|o)\s[^.?!]{0,20}$/i;
const BOLD = /\*\*(.+?)\*\*/g;
const QUOTED = /["“«](.+?)["”»]/g;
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
  if (!asks(question) || !EITHER.test(question)) {
    return [];
  }
  const spans = [...question.matchAll(question.includes("**") ? BOLD : QUOTED)];
  const choices = spans.map((span) =>
    plainText(span[1] ?? "")
      .trim()
      .replace(/^["“'«]+|["”'»]+$/g, ""),
  );
  // The last two with nothing but "or" and small words between them.
  const [first, last] = spans.slice(-2);
  const between = first && last ? question.slice(first.index + first[0].length, last.index) : "";
  const fit =
    choices.length >= MIN &&
    choices.length <= MAX &&
    EITHER_BETWEEN.test(between) &&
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
  const question = after && asks(after) ? after : before.includes("?") ? before : "";
  if (!PICKS.some((asked) => asked.test(question)) || after.length > AFTER_MAX) {
    return [];
  }
  const choices = list.items.map((item) => plainText(item).trim());
  const fit = choices.every(
    // A list of questions is not a list of answers.
    (choice) => choice !== "" && choice.length <= CHOICE_MAX && !asks(choice),
  );
  return fit && new Set(choices).size === choices.length ? choices : [];
}

/** Whether `text` ends with a question a yes or a no answers. */
export function asksYesOrNo(text: string): boolean {
  if (!asks(text)) {
    return false;
  }
  const question = plainText(lastSentence(text)).replace(/^[^\p{L}]+/u, "");
  return YES_NO.test(question) && !EITHER.test(question);
}

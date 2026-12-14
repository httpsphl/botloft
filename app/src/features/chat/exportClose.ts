// What the text of one message may leave open in a saved conversation
// (spec 40.9): a code block, or a block of HTML that only ends at its own
// mark (a comment, `<pre>`: CommonMark 4.6, kinds 1 to 5). Left open, either
// would swallow every message after it when the file is read as Markdown.

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HTML = /^ {0,3}<(!--|\?|!\[CDATA\[|![a-z]|(?:pre|script|style|textarea)(?=[\s>]|$))/i;

/** The mark that ends the block of HTML `line` starts, when it starts one. */
function htmlEnd(line: string): string | null {
  const kind = HTML.exec(line)?.[1]?.toLowerCase();
  if (kind === undefined) {
    return null;
  }
  if (kind === "!--") {
    return "-->";
  }
  if (kind === "?") {
    return "?>";
  }
  if (kind === "![cdata[") {
    return "]]>";
  }
  return kind.startsWith("!") ? ">" : `</${kind}>`;
}

/**
 * `text` with the block it leaves open closed at its end, so one cut-short
 * block does not swallow the rest of the file. Text with nothing open comes
 * back as it is.
 */
export function closeOpen(text: string): string {
  let fence: string | null = null;
  let html: string | null = null;
  for (const line of text.split("\n")) {
    if (html !== null) {
      // Inside such a block nothing else starts: only its end mark counts.
      if (line.toLowerCase().includes(html)) {
        html = null;
      }
      continue;
    }
    const found = FENCE.exec(line);
    if (found) {
      const [, mark = "", rest = ""] = found;
      if (fence === null) {
        // A backtick fence's info string has no backticks (CommonMark 4.5).
        if (!(mark.startsWith("`") && rest.includes("`"))) {
          fence = mark;
        }
      } else if (mark[0] === fence[0] && mark.length >= fence.length && rest.trim() === "") {
        fence = null;
      }
      continue;
    }
    if (fence === null) {
      const end = htmlEnd(line);
      // The end mark may come on the line that starts the block.
      if (end !== null && !line.toLowerCase().includes(end)) {
        html = end;
      }
    }
  }
  const closing = fence ?? html;
  return closing === null ? text : `${text}\n${closing}`;
}

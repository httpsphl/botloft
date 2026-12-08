// A search's snippet as the screen shows it (spec 8.8): the words around
// what was found, the found ones marked, without a bot's markdown marks.
// Shared by the computer's search and the phone's (spec 28.18).

import { SNIPPET_MARKS } from "./protocol.gen";

/** Text without the markdown marks a bot writes (bold, code, headings, quotes). */
function plain(text: string): string {
  return text.replace(/\*+|__|~~|`+/g, "").replace(/(^|\s)(#{1,6}|>)\s/g, "$1");
}

/** The snippet as text and highlighted parts, in order, without markdown marks. */
export function snippetParts(snippet: string): { text: string; found: boolean }[] {
  const parts: { text: string; found: boolean }[] = [];
  for (const piece of snippet.split(SNIPPET_MARKS.open)) {
    const close = piece.indexOf(SNIPPET_MARKS.close);
    if (close < 0) {
      parts.push({ text: plain(piece), found: false });
    } else {
      parts.push({ text: plain(piece.slice(0, close)), found: true });
      parts.push({ text: plain(piece.slice(close + 1)), found: false });
    }
  }
  return parts.filter((part) => part.text !== "");
}

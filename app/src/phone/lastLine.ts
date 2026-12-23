// The last thing in an agent's chat, on the phone's lists (spec 28.12): the
// phone's own version of the computer's line (`activityText`), with a word
// for what it is before it.

import { noticeText } from "../features/chat/noticeText";
import { DOCUMENT_TOOL } from "../features/documents/kinds";
import type { Messages } from "../i18n";
import type { Activity } from "../lib/protocol.gen";

/** What it says: a notice in the owner's language, as in the chat. */
export const lastWords = (last: Activity, t: Messages): string =>
  last.kind === "notice" ? noticeText(last, t.chat.notice) : last.text;

/** What it is: "Replied", "Asks to use", or how an answered request ended. */
function lastKind(last: Activity, t: Messages): string {
  // A document says so (spec 48.4).
  if (last.tool === DOCUMENT_TOOL) {
    return t.documents.kinds.other;
  }
  if (last.kind === "approval" && last.status && last.status !== "pending") {
    return t.phone.approval.ended[last.status];
  }
  return t.phone.chats.kind[last.kind];
}

/** Both, in one line. */
export function lastLine(last: Activity, t: Messages): string {
  const kind = lastKind(last, t);
  return `${kind ? `${kind}: ` : ""}${lastWords(last, t)}`;
}

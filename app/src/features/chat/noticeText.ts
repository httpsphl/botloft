// The words of a notice in the chat (spec 8.2), shared by the chat's row,
// the saved conversation (spec 40.9) and the conversation list's line (11.2).

import type { Messages } from "../../i18n";
import type { NoticeItem } from "../../lib/protocol.gen";

/** The app's own words for notices it knows; the daemon's text otherwise. */
export function noticeText(
  notice: Pick<NoticeItem, "code" | "text">,
  words: Messages["chat"]["notice"],
): string {
  switch (notice.code) {
    case "signed_out":
      return words.signedOut;
    case "api_key_failed":
      return words.apiKeyFailed;
    case "usage_limit":
      return words.usageLimit;
    case "turn_failed":
      return words.turnFailed(notice.text);
    case "model_unavailable":
      return words.modelUnavailable;
    case "compacted":
      return words.compacted;
    case "auto_compacted":
      return words.autoCompacted;
    case "compact_failed":
      return words.compactFailed(notice.text);
    case "fresh_start":
      return words.freshStart;
    case "engine_changed":
      return words.engineChanged(notice.text);
    case "stuck_turn":
      return words.stuckTurn;
    case "engine_signed_out":
      return words.engineSignedOut;
    case "engine_limit":
      return words.engineLimit;
    default:
      return notice.text;
  }
}

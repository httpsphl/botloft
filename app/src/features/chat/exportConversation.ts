// Saving a conversation as a Markdown file where the owner picks (spec
// 40.9). The whole conversation is read first, page by page through
// `chat.history`; then the Save dialog opens and the text is written in
// pieces like any other download (spec 15.2).

import type { BotloftApi } from "../../lib/api";
import { encodeBytes } from "../../lib/base64";
import { isoDay } from "../../lib/format";
import type { Host } from "../../lib/host";
import type { BotId, ChatItem, ConversationId } from "../../lib/protocol.gen";
import { saveFrom } from "../../lib/transfer";
import { conversationMarkdown, type ExportContext } from "./exportMarkdown";

/** The most `chat.history` gives in one page. */
export const HISTORY_PAGE = 200;
/** Bytes handed to the host in one write. */
const PIECE = 768 * 1024;
/** The longest file name, before `.md`. */
const NAME_MAX = 80;

/** A part of a file name, without what Windows refuses. */
function plain(text: string): string {
  const kept = text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what goes
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return kept.replace(/[. ]+$/, "");
}

/** The first `max` UTF-16 units of `text`, never half of a character such as an emoji. */
function cut(text: string, max: number): string {
  return text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
}

/** "Scout - Trip plans - 2026-12-14.md"; the agent's name keeps up to half, the title the rest. */
export function exportName(agent: string, title: string, now: number, fallback: string): string {
  const day = isoDay(now);
  const who = plain(cut(plain(agent), NAME_MAX / 2));
  const fixed = [who, day].filter(Boolean).join(" - ").length;
  const room = Math.max(0, NAME_MAX - fixed - " - ".length);
  const what = plain(cut(plain(title), room));
  const parts = [who, what].filter(Boolean);
  return `${[...(parts.length > 0 ? parts : [fallback]), day].join(" - ")}.md`;
}

/** Every item of the conversation, oldest first. */
export async function readWhole(
  api: BotloftApi,
  botId: BotId,
  conversationId: ConversationId,
): Promise<ChatItem[]> {
  const pages: ChatItem[][] = [];
  let before: string | undefined;
  for (;;) {
    const page = await api.call("chat.history", {
      botId,
      conversationId,
      limit: HISTORY_PAGE,
      ...(before === undefined ? {} : { before }),
    });
    pages.push(page);
    const oldest = page[page.length - 1];
    if (page.length < HISTORY_PAGE || !oldest) {
      break;
    }
    before = oldest.id;
  }
  // Pages come newest first, each newest first too.
  return pages.flat().reverse();
}

/**
 * Saves the conversation; false when the owner cancels the Save dialog. The
 * whole conversation is read before the dialog opens: the dialog creates the
 * file (emptying one the owner chose to replace), so a read that fails must
 * not come after it.
 */
export async function exportConversation(
  api: BotloftApi,
  host: Host,
  botId: BotId,
  conversationId: ConversationId,
  context: Omit<ExportContext, "now">,
  now = Date.now(),
): Promise<boolean> {
  const fallback = context.words.conversations.exportFallback;
  const name = exportName(context.agent, context.title, now, fallback);
  const items = await readWhole(api, botId, conversationId);
  const bytes = new TextEncoder().encode(conversationMarkdown(items, { ...context, now }));
  return saveFrom(host, name, (offset) =>
    Promise.resolve({
      data: encodeBytes(bytes.subarray(offset, offset + PIECE)),
      size: bytes.length,
    }),
  );
}

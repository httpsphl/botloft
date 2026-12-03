// Saving a document as a file where the owner picks (spec 48.6): the page
// as HTML, or printed to PDF by the daemon. The Save dialog comes first;
// the page is built, and printed, only once the owner chose where.

import type { BotloftApi } from "../../lib/api";
import { decodedSize, encodeBytes } from "../../lib/base64";
import type { Host } from "../../lib/host";
import type { CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { saveFrom } from "../../lib/transfer";
import { documentPage, fileName } from "./page";
import { pagePictures } from "./pictures";

export type SaveFormat = "html" | "pdf";

export interface Saved {
  item: ChatItem;
  card: CardItem;
  doc: CardDocument;
  bot: string;
  /** The name when the title leaves none: the document's kind. */
  fallback: string;
}

/** Saves the document as `format`; false when the owner cancels. */
export function saveDocument(
  api: BotloftApi,
  host: Host,
  saved: Saved,
  format: SaveFormat,
): Promise<boolean> {
  const name = fileName(saved.card.title, saved.fallback, format);
  return saveFrom(host, name, async () => {
    const pictures = await pagePictures(api, saved.item, saved.card);
    const page = await documentPage(saved.item, saved.card, saved.doc, saved.bot, pictures);
    const data =
      format === "html"
        ? encodeBytes(new TextEncoder().encode(page))
        : (await api.call("documents.pdf", { html: page })).data;
    return { data, size: decodedSize(data) };
  });
}

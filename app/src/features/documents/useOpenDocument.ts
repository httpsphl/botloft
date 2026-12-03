// What the document panel beside each bot's chat shows (spec 48.5): one
// document, or the list of them (null). Kept until the app closes, so it is
// there again when the owner comes back to the bot, and kept current: a new
// version or an answer reaches the open document by `chat.item`.

import { useEffect, useState } from "react";
import type { BotId, ChatItem } from "../../lib/protocol.gen";
import type { BotPanel } from "../../store/app";
import { useApi } from "../../store/context";
import { useStable } from "../../ui/useStable";

export function useOpenDocument(botId: BotId) {
  const api = useApi();
  const [open, setOpen] = useState<Partial<Record<BotId, ChatItem | null>>>({});
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name !== "chat.item") {
          return;
        }
        const { item } = event.params;
        setOpen((known) => {
          const shown = known[item.botId];
          return shown?.id === item.id && item.updatedAt >= shown.updatedAt
            ? { ...known, [item.botId]: item }
            : known;
        });
      }),
    [api],
  );
  const show = (item: ChatItem | null) => setOpen((known) => ({ ...known, [botId]: item }));
  return { item: open[botId] ?? null, show };
}

/**
 * The document panel of a bot's view: a document's card opens it, the
 * header's button opens the list or closes the panel, and the list opens a
 * document. `leaving` runs first, for the panel being left.
 */
export function useDocumentSide(
  botId: BotId,
  side: BotPanel | null,
  setSide: (panel: BotPanel | null) => void,
  leaving: () => void,
) {
  const doc = useOpenDocument(botId);
  const open = useStable((item: ChatItem | null) => {
    if (side !== "document") {
      leaving();
    }
    doc.show(item);
    setSide("document");
  });
  const toggle = () => (side === "document" ? setSide(null) : open(null));
  return { item: doc.item, open, toggle };
}

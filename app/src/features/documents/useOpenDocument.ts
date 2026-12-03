// The document open beside each bot's chat (spec 48.5), kept until the app
// closes so it is there again when the owner comes back to the bot, and
// kept current: a new version or an answer reaches it by `chat.item`.

import { useEffect, useState } from "react";
import type { BotId, ChatItem } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";

export function useOpenDocument(botId: BotId) {
  const api = useApi();
  const [open, setOpen] = useState<Partial<Record<BotId, ChatItem>>>({});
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
  const show = (item: ChatItem) => setOpen((known) => ({ ...known, [item.botId]: item }));
  return { item: open[botId] ?? null, show };
}

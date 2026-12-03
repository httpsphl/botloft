// A bot's documents, newest first (spec 48.5): read when the list opens and
// kept current by `chat.item`, a new one on top and a new version in place.

import { useEffect, useState } from "react";
import { errorText } from "../../lib/api";
import type { BotId, ChatItem } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";

export interface BotDocuments {
  items: ChatItem[];
  loading: boolean;
  error: string | null;
}

const isDocument = (item: ChatItem) => item.body.kind === "card" && Boolean(item.body.document);

export function useDocuments(botId: BotId): BotDocuments {
  const api = useApi();
  const open = useApp((state) => state.connection.kind === "open");
  const [state, setState] = useState<BotDocuments>({ items: [], loading: true, error: null });

  useEffect(() => {
    if (!open) {
      return;
    }
    let alive = true;
    setState({ items: [], loading: true, error: null });
    // Subscribed first: what arrives while the list loads is newer.
    const unsubscribe = api.subscribe((event) => {
      if (event.name !== "chat.item") {
        return;
      }
      const { item } = event.params;
      if (item.botId !== botId || !isDocument(item)) {
        return;
      }
      setState((current) => {
        const known = current.items.some((entry) => entry.id === item.id);
        return {
          ...current,
          items: known
            ? current.items.map((entry) => (entry.id === item.id ? item : entry))
            : [item, ...current.items],
        };
      });
    });
    api.call("documents.list", { botId }).then(
      (items) => {
        if (alive) {
          setState((current) => {
            const later = current.items.filter((item) => !items.some((one) => one.id === item.id));
            return { items: [...later, ...items], loading: false, error: null };
          });
        }
      },
      (failure) => {
        if (alive) {
          setState((current) => ({ ...current, loading: false, error: errorText(failure) }));
        }
      },
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [api, botId, open]);

  return state;
}

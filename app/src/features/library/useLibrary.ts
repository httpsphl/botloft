// What every agent made (`library.list`, spec 51): read when the page opens
// and again when a turn ends, since only a look at the folders tells what a
// command made; the turns of a second are one read. A document an agent
// changes, or the owner answers, changes in place at once.

import { useEffect } from "react";
import type { ChatItem, Library } from "../../lib/protocol.gen";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

const SETTLE_MS = 1000;

export function useLibrary(): Read<Library> {
  const api = useApi();
  const read = useRead(() => api.call("library.list"), []);
  const { retry, set } = read;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = api.subscribe((event) => {
      if (event.name !== "chat.item") {
        return;
      }
      const { item } = event.params;
      if (item.body.kind === "turn") {
        clearTimeout(timer);
        timer = setTimeout(() => void retry(), SETTLE_MS);
      } else if (item.body.kind === "card" && item.body.document) {
        set((current) => current && { ...current, documents: put(current.documents, item) });
      }
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [api, retry, set]);
  return read;
}

function put(documents: ChatItem[], item: ChatItem): ChatItem[] {
  return documents.some((each) => each.id === item.id)
    ? documents.map((each) => (each.id === item.id ? item : each))
    : [item, ...documents];
}

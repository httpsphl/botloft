// The read marks of an open News tab (spec 49.5): the items that were unread
// when it opened keep their "New" mark while it stays open, and the daemon is
// told they were read, so the number on the tab goes to zero.

import { useEffect, useRef, useState } from "react";
import type { BotId } from "../../lib/protocol.gen";
import { useNewsActions } from "./actions";
import { useUnreadIds } from "./selectors";

/** How long a failed `posts.read` waits before its one more try. */
export const READ_RETRY_MS = 2000;

/** The ids that count as new on this opening of the tab. */
export function useReadMarks(botId: BotId): ReadonlySet<string> {
  const unread = useUnreadIds(botId);
  const actions = useNewsActions();
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  // Marked already: a notification that an item was read does not ask again.
  const marked = useRef(new Set<string>());
  // The tries still waiting, dropped when the tab closes.
  const retries = useRef(new Set<ReturnType<typeof setTimeout>>());
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    const waiting = retries.current;
    return () => {
      open.current = false;
      for (const timer of waiting) {
        clearTimeout(timer);
      }
      waiting.clear();
    };
  }, []);
  useEffect(() => {
    const added = unread.filter((id) => !marked.current.has(id));
    if (added.length === 0) {
      return;
    }
    for (const id of added) {
      marked.current.add(id);
    }
    setFresh((now) => new Set([...now, ...added]));
    // Left for the next opening, or the next item that arrives.
    const forget = () => {
      for (const id of added) {
        marked.current.delete(id);
      }
    };
    actions.read(botId).catch(() => {
      if (!open.current) {
        return;
      }
      // Once more, a moment later: a short hiccup should not leave the number up.
      const timer = setTimeout(() => {
        retries.current.delete(timer);
        actions.read(botId).catch(forget);
      }, READ_RETRY_MS);
      retries.current.add(timer);
    });
  }, [unread, actions, botId]);
  return fresh;
}

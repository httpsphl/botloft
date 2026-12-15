// The requests waiting for the owner in every crew (spec 15.1), as
// `cards.list` gives them, with the phone's rules (28.5), the questions as
// cards, and the agents' requests for a key (32.5), which only open the chat.
// Read when the page opens and when the connection comes back, and again
// when a request, a question, a request for a key or a bot's state changes,
// or a conversation is deleted, the changes of 200 ms read once. The home answers questions from the
// store.

import { useCallback, useEffect, useRef } from "react";
import type { ApprovalCard, Cards, KeyCard, QuestionCard } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

const SETTLE_MS = 200;

/** What a Botloft from before the cards shows: nothing waiting. */
const NOTHING: Cards = { approvals: [], questions: [], keys: [] };

export function useRequests(): {
  /** Oldest first; null until the first read. */
  requests: ApprovalCard[] | null;
  /** The open questions, oldest first; null until the first read. */
  questions: QuestionCard[] | null;
  /** The open requests for a key, oldest first; null until the first read. */
  keys: KeyCard[] | null;
  /** Why the read failed, while nothing was read yet (spec 15.3). */
  error: unknown | null;
  /** Reads again now, after a failure. */
  retry(): Promise<void>;
  /** Takes an answered request off at once, before the next read. */
  drop(approvalId: string): void;
  /** Reads again soon, as after an answer that may not have gone through. */
  refresh(): void;
} {
  const api = useApi();
  // The connection coming back reads again by itself (`useRead`).
  const cards = useRead<Cards>(() => api.call("cards.list"), [], { none: noneOn(NOTHING) });
  const { retry, set } = cards;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(retry, SETTLE_MS);
  }, [retry]);

  useEffect(() => {
    const stop = api.subscribe((event) => {
      const kind = event.name === "chat.item" ? event.params.item.body.kind : null;
      if (
        kind === "approval" ||
        kind === "question" ||
        kind === "key_request" ||
        event.name === "question.changed" ||
        event.name === "bot.state" ||
        // Its requests for a key went with it (spec 40.3).
        event.name === "conversation.deleted"
      ) {
        refresh();
      }
    });
    return () => {
      clearTimeout(timer.current);
      stop();
    };
  }, [api, refresh]);

  const drop = useCallback(
    (approvalId: string) =>
      set((current) =>
        current
          ? { ...current, approvals: current.approvals.filter((c) => c.approvalId !== approvalId) }
          : null,
      ),
    [set],
  );
  const value = cards.value;
  return {
    requests: value?.approvals ?? null,
    questions: value?.questions ?? null,
    // A daemon from before the requests for a key has no `keys`.
    keys: value ? (value.keys ?? []) : null,
    error: cards.error,
    retry,
    drop,
    refresh,
  };
}

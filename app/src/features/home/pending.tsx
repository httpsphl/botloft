// What waits for the owner (spec 15.1, 23.5): the home lists it under
// "Needs you" and the Home button on the rail counts it, the same number.
// One read of `cards.list` serves both, from the workspace down.

import { createContext, type ReactNode, useContext } from "react";
import type { Bot } from "../../lib/protocol.gen";
import type { AppState } from "../../store/app";
import { useApp } from "../../store/context";
import { openQuestions } from "../../store/questions";
import { unseenFailures } from "../../store/seen";
import { actionableDead } from "../messages/FailedDeliveries";
import { useRequests } from "./useRequests";

type Cards = ReturnType<typeof useRequests>;

/** Outside the workspace (the site's demo), no cards are read. */
const NONE: Cards = {
  requests: null,
  questions: null,
  keys: null,
  error: null,
  retry: () => Promise.resolve(),
  drop() {},
  refresh() {},
};

const PendingCards = createContext<Cards>(NONE);

export function PendingProvider({ children }: { children: ReactNode }) {
  const cards = useRequests();
  return <PendingCards.Provider value={cards}>{children}</PendingCards.Provider>;
}

/** The requests and the requests for a key, as the workspace last read them. */
export function usePendingCards(): Cards {
  return useContext(PendingCards);
}

/** Agents that stopped because their engine is signed out. */
export function signedOut(state: AppState): Bot[] {
  return Object.values(state.bots).filter((bot) => bot.state === "auth_error" && !bot.archivedAt);
}

/**
 * How many things wait, one by one, as "Needs you" lists them: requests,
 * requests for a key, questions and notes, messages that were not delivered,
 * signed-out agents and routines that failed.
 */
export function usePendingCount(): number {
  const { requests, keys } = usePendingCards();
  const rest = useApp(
    (state) =>
      openQuestions(state).length +
      actionableDead(state).length +
      signedOut(state).length +
      unseenFailures(state).length,
  );
  return (requests?.length ?? 0) + (keys?.length ?? 0) + rest;
}

// The owner's routines on the phone (spec 28.17): the Routines tab and the
// sheet of one routine. The words the app already has come from `routines`.

export const phoneRoutines = {
  loading: "Reading the routines…",
  empty:
    "A routine makes an agent work on its own at set times. Create one on your computer, or ask an agent in the chat.",
  /** The sheet of one routine. */
  of: (bot: string) => `Routine of ${bot}`,
  asks: "What it asks",
  cut: "The rest is on your computer.",
  lastRuns: "Last runs",
  loadFailed: "Could not read this routine.",
  retry: "Try again",
  /** An agent's wait runs when what it waits for happens. */
  waits: "It runs by itself when what it waits for happens.",
  failed: {
    failed: "That did not go through. Try again.",
    offline: "The computer did not answer. Try again when it is on.",
    rate_limited: "Too many changes in a row. Wait a minute and try again.",
    not_found: "This routine is no longer there.",
    invalid: "This routine does not take that change.",
  } as Record<string, string>,
};

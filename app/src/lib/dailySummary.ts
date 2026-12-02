// The daily summary (spec 29.2) is a routine like any other, for the crew's
// chief. The app and the daemon know it by the tool its request names; a
// wait (spec 20.14) never is one.

import type { Routine } from "./protocol.gen";

export const SUMMARY_TOOL = "crew_activity";

export const isDailySummary = (routine: Routine): boolean =>
  routine.prompt.includes(SUMMARY_TOOL) && routine.schedule.kind !== "wait";

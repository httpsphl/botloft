// What the "Following" tab reads from the store (spec 49.4): plain
// functions over the state, and thin hooks over them.

import { useShallow } from "zustand/react/shallow";
import type { BotId, Routine, RoutineId, Tracker } from "../../lib/protocol.gen";
import { type AppState, routinesOf } from "../../store/app";
import { useApp } from "../../store/context";
import { hiddenNewsRoutine } from "../news/selectors";

/** How many an agent follows at once: the daemon's limit (spec 49.4). */
export const TRACKERS_PER_BOT = 20;

/** Where a tracker sits in the list: attention, then active, paused, done. */
function rank(tracker: Tracker, held: string | null): number {
  if (tracker.attention || tracker.id === held) {
    return 0;
  }
  return { active: 1, paused: 2, done: 3 }[tracker.state];
}

/**
 * The list's order: by group, then the most recently changed first. `held`
 * stays with those that need attention: the row the owner opened to see it
 * does not move under the click.
 */
export function sortTrackers(list: Tracker[], held: string | null = null): Tracker[] {
  const moved = (tracker: Tracker) => tracker.changedAt ?? tracker.createdAt;
  return [...list].sort(
    (a, b) => rank(a, held) - rank(b, held) || moved(b) - moved(a) || b.id.localeCompare(a.id),
  );
}

/** The trackers of `botId` that are not archived, in the list's order. */
export function trackersOf(state: AppState, botId: BotId): Tracker[] {
  return sortTrackers(Object.values(state.trackers).filter((tracker) => tracker.botId === botId));
}

/** How many of `botId` are not done: the number on the tab. */
export function openTrackerCount(state: AppState, botId: BotId): number {
  return Object.values(state.trackers).filter(
    (tracker) => tracker.botId === botId && tracker.state !== "done",
  ).length;
}

/** Whether `botId` follows anything, done ones included: it has the tab then. */
export function follows(state: AppState, botId: BotId): boolean {
  return Object.values(state.trackers).some((tracker) => tracker.botId === botId);
}

/** The routines that check a tracker; they are managed in its tab. */
export function trackerRoutineIds(state: AppState): Set<RoutineId> {
  return new Set(Object.values(state.trackers).map((tracker) => tracker.routineId));
}

/**
 * The routines of `botId` that no tracker owns, oldest first, and that are
 * not the main assistant's news routine: that one is managed in News.
 */
export function listedRoutinesOf(state: AppState, botId: BotId): Routine[] {
  const owned = trackerRoutineIds(state);
  const news = hiddenNewsRoutine(state, botId);
  return routinesOf(state, botId).filter(
    (routine) => !owned.has(routine.id) && routine.id !== news,
  );
}

/** Which tabs hold the routines of `botId` that its Routines tab leaves out. */
export type Elsewhere = "none" | "following" | "news" | "both";

/** Where the routines left out of the Routines tab of `botId` are. */
export function elsewhereOf(state: AppState, botId: BotId): Elsewhere {
  const owned = trackerRoutineIds(state);
  const following = routinesOf(state, botId).some((routine) => owned.has(routine.id));
  const news = hiddenNewsRoutine(state, botId) !== null;
  if (following && news) {
    return "both";
  }
  return following ? "following" : news ? "news" : "none";
}

/** The trackers of `botId` in the list's order; the same array while they hold. */
export function useTrackers(botId: BotId): Tracker[] {
  return useApp(useShallow((state) => trackersOf(state, botId)));
}

/** How many of `botId` are not done. */
export function useOpenTrackerCount(botId: BotId): number {
  return useApp((state) => openTrackerCount(state, botId));
}

/** Whether `botId` follows anything. */
export function useFollows(botId: BotId): boolean {
  return useApp((state) => follows(state, botId));
}

/** The routines of `botId` for its Routines tab: those of its trackers left out. */
export function useListedRoutines(botId: BotId): Routine[] {
  return useApp(useShallow((state) => listedRoutinesOf(state, botId)));
}

/** Where the routines its Routines tab leaves out are. */
export function useElsewhere(botId: BotId): Elsewhere {
  return useApp((state) => elsewhereOf(state, botId));
}

/** The tracker with `id`, or undefined once it is gone. */
export function useTracker(id: string): Tracker | undefined {
  return useApp((state) => state.trackers[id]);
}

// Where a part of the screen that broke is told (ErrorBoundary.tsx). The
// console hears it, and so does the window's short list of problems
// (problems.ts, spec 52.2), kept for a report the owner may choose to send:
// in memory and in this window's sessionStorage, which the browser engine
// may keep on disk until the session ends. Nothing leaves the computer on its
// own; no props nor chat content go with it, only the error and where in the
// screen it happened. A window that can never send a report (the phone, the
// setup) passes no layer, and only the console hears it.

import { type ProblemLayer, recordProblem } from "./problems";

/** Marks the line in the console. */
export const CRASH_PREFIX = "[botloft] a part of the screen broke:";

type Listener = (error: unknown, componentStack: string) => void;

const listeners = new Set<Listener>();

/**
 * Tells the console, the list of problems and whoever listens (the tests),
 * once per crash. `layer` says which boundary caught it; `null` records
 * nothing (a window that cannot send a report).
 */
export function reportCrash(
  error: unknown,
  componentStack: string,
  layer: ProblemLayer | null,
): void {
  console.error(CRASH_PREFIX, error, componentStack);
  if (layer !== null) {
    recordProblem(error, componentStack, layer);
  }
  for (const listener of listeners) {
    listener(error, componentStack);
  }
}

/** Hears every crash a boundary catches; returns the unsubscribe function. */
export function onCrash(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The error's name and message, for the folded Details of a fallback. */
export function crashText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Loads the page again; an object, so a test can stand in for it. */
export const page = {
  reload(): void {
    window.location.reload();
  },
};

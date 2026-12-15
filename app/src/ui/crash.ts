// Where a part of the screen that broke is told (ErrorBoundary.tsx). Only
// the console hears it: nothing leaves the computer and nothing is written
// to disk, and no props nor chat content go with it, only the error and
// where in the screen it happened.

/** Marks the line in the console. */
export const CRASH_PREFIX = "[botloft] a part of the screen broke:";

type Listener = (error: unknown, componentStack: string) => void;

const listeners = new Set<Listener>();

/** Tells the console, and whoever listens (the tests), once per crash. */
export function reportCrash(error: unknown, componentStack: string): void {
  console.error(CRASH_PREFIX, error, componentStack);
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

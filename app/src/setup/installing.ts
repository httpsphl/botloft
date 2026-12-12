// Whether an installation runs behind the setup window (spec 15.7). It
// lives outside the page, so the screen of a window that broke
// (Crashed.tsx) knows the installer still works and offers no Reload nor
// Close until it ends.

import { useSyncExternalStore } from "react";

let running = false;
const listeners = new Set<() => void>();

export const installing = {
  get: (): boolean => running,
  set(next: boolean): void {
    running = next;
    for (const listener of listeners) {
      listener();
    }
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useInstalling(): boolean {
  return useSyncExternalStore(installing.subscribe, installing.get);
}

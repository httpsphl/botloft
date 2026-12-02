// The app store's React context alone, without the store itself: a mascot
// reads its bot from it where there is one (useOptionalApp), and the site
// and the phone, which have none, then bundle no store (context.tsx makes
// it, with everything it needs).

import { createContext, useContext } from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { AppState, AppStore } from "./app";

export const StoreContext = createContext<AppStore | null>(null);

const NO_STORE: StoreApi<AppState | null> = createStore<AppState | null>()(() => null);

/** From the store where there is one, else `fallback`: a mascot also shows outside the app. */
export function useOptionalApp<T>(selector: (state: AppState) => T, fallback: T): T {
  const store = useContext(StoreContext) as StoreApi<AppState | null> | null;
  return useStore(store ?? NO_STORE, (state) => (state ? selector(state) : fallback));
}

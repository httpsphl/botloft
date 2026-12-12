// One read of something the owner looks at, with what it gave or why it
// failed (spec 15.3): read when shown, again when `deps` change, when the
// connection comes back and on `retry()`. A failure never wipes what was
// already there, and an answer that was overtaken by a newer read is dropped.
// The failure stays on screen while another read runs, so "Try again" keeps
// its notice until a read works; one that fails again only replaces it. A
// read cut by a lost connection changes nothing: it runs again on reopening.

import { type DependencyList, useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "../store/context";
import { isConnectionLost } from "./rpcErrors";

export interface Read<T> {
  /** `null` until the first answer. */
  value: T | null;
  /**
   * Why the last read failed; kept while another runs, cleared when one
   * works or `set` gives a value.
   */
  error: unknown | null;
  /** Reads again, keeping what is shown meanwhile; settles with that read, never rejects. */
  retry(): Promise<void>;
  /** Patches the value, as after an event or an action that answered with it. */
  set(next: T | null | ((current: T | null) => T | null)): void;
}

export interface ReadOptions<T> {
  /**
   * The value for a failure that means "there is none" (see `noneOn` in
   * `rpcErrors`), or `undefined` when it is a failure to show. Used only
   * while there is no value yet.
   */
  none?: (error: unknown) => T | undefined;
}

interface State<T> {
  value: T | null;
  error: unknown | null;
}

export function useRead<T>(
  read: () => Promise<T>,
  deps: DependencyList,
  options: ReadOptions<T> = {},
): Read<T> {
  const api = useApi();
  const [state, setState] = useState<State<T>>({ value: null, error: null });
  // The newest `read` and `none`, so that only `deps` start a new read.
  const latest = useRef({ read, none: options.none });
  latest.current = { read, none: options.none };
  const again = useRef<() => Promise<void>>(() => Promise.resolve());

  // `deps` are the caller's, as for `useEffect`.
  useEffect(() => {
    let alive = true;
    let ticket = 0;
    // Other `deps`, another thing: what the last one showed does not belong.
    setState((current) =>
      current.value === null && current.error === null ? current : { value: null, error: null },
    );
    const start = (): Promise<void> => {
      ticket += 1;
      const mine = ticket;
      return latest.current.read().then(
        (value) => {
          if (alive && mine === ticket) {
            setState({ value, error: null });
          }
        },
        (error: unknown) => {
          // A lost connection reads again as it reopens.
          if (!alive || mine !== ticket || isConnectionLost(error)) {
            return;
          }
          const none = latest.current.none;
          setState((current) => {
            if (current.value === null) {
              const empty = none?.(error);
              if (empty !== undefined) {
                return { value: empty, error: null };
              }
            }
            return { value: current.value, error };
          });
        },
      );
    };
    again.current = start;
    // What changed while the connection was away, and what failed with it.
    const stop = api.onConnection((connection) => {
      if (connection.kind === "open") {
        void start();
      }
    });
    void start();
    return () => {
      alive = false;
      again.current = () => Promise.resolve();
      stop();
    };
  }, [api, ...deps]);

  const retry = useCallback(() => again.current(), []);
  const set = useCallback((next: T | null | ((current: T | null) => T | null)) => {
    setState((current) => {
      const value =
        typeof next === "function"
          ? (next as (current: T | null) => T | null)(current.value)
          : next;
      return { value, error: value === null ? current.error : null };
    });
  }, []);
  return { value: state.value, error: state.error, retry, set };
}

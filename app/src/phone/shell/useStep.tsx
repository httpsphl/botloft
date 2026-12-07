// The steps back, for the screens: one `Nav` for the page, and a hook that
// makes a screen or sheet one step while it is open.

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Nav } from "./nav";

const NavContext = createContext<Nav | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const [nav] = useState(() => new Nav());
  // Before any screen inside opens its step (those wait for passive effects).
  useLayoutEffect(() => {
    nav.start();
    const onPop = (event: PopStateEvent) => nav.popped(event.state);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [nav]);
  return <NavContext.Provider value={nav}>{children}</NavContext.Provider>;
}

/**
 * While `open`, this is one step back: the phone's back calls `close`, and
 * closing it from the page takes its step of history back too. Outside a
 * `NavProvider` (the lock screen) it does nothing.
 */
export function useStep(open: boolean, close: () => void): void {
  const nav = useContext(NavContext);
  const latest = useRef(close);
  latest.current = close;
  const id = useRef<number | null>(null);
  useEffect(() => {
    if (!nav) {
      return;
    }
    if (open && id.current === null) {
      id.current = nav.open(() => {
        id.current = null;
        latest.current();
      });
    } else if (!open && id.current !== null) {
      const was = id.current;
      id.current = null;
      nav.closed(was);
    }
  }, [nav, open]);
  useEffect(
    () => () => {
      if (nav && id.current !== null) {
        const was = id.current;
        id.current = null;
        nav.closed(was);
      }
    },
    [nav],
  );
}

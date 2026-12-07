// The screens of the phone (spec 28.7): the tabs underneath, and one screen
// on top (a chat). The screen on top owns the page while it is open, so it
// scrolls as any page; the tabs stay mounted underneath, hidden, and come
// back where they were. It slides in from the right, slides out the same
// way, and on an installed iPhone, which has no back gesture of its own, it
// can be dragged away from the left edge.

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EdgeStrip } from "./EdgeStrip";

export interface Top {
  /** A new key is a new screen. */
  key: string;
  node: ReactNode;
}

/** As long as the slide in shell.css. */
const SLIDE_MS = 220;

export function lessMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Installed on the Home Screen: no browser around it, and no gesture of its own on an iPhone. */
function installed(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(display-mode: standalone)").matches === true
  );
}

export function Stack({
  root,
  top,
  back,
  edge = installed(),
}: {
  root: ReactNode;
  top: Top | null;
  /** The screen on top asks to go: the page closes it, and `top` turns null. */
  back(): void;
  /** Whether the left edge drags the screen away. */
  edge?: boolean;
}) {
  const lastTop = useRef<Top | null>(null);
  const key = top?.key ?? null;
  const [shownKey, setShownKey] = useState(key);
  const [leaving, setLeaving] = useState<Top | null>(null);
  const [peek, setPeek] = useState(false);
  /** Still sliding in: only a new screen slides, not one dragged back in place. */
  const [fresh, setFresh] = useState(key !== null);
  // The screen that went keeps its last look while it slides out.
  if (key !== shownKey) {
    setShownKey(key);
    setPeek(false);
    setFresh(key !== null);
    setLeaving(key === null && lastTop.current && !lessMotion() ? lastTop.current : null);
  }
  if (top) {
    lastTop.current = top;
  }
  const shown = top ?? leaving;
  /** The screen on top is out of the page's flow: sliding out, or dragged. */
  const floating = shown !== null && (leaving !== null || peek);
  const rootHidden = top !== null && !peek;

  const layer = useRef<HTMLDivElement>(null);
  const rootY = useRef(0);
  const topY = useRef(0);
  const rootShows = useRef(!rootHidden);
  rootShows.current = !rootHidden;
  useEffect(() => {
    const onScroll = () => {
      if (rootShows.current) {
        rootY.current = window.scrollY;
      } else {
        topY.current = window.scrollY;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Whichever owns the page goes back to where it was.
  useLayoutEffect(() => {
    if (rootHidden) {
      window.scrollTo?.({ top: topY.current });
    } else {
      window.scrollTo?.({ top: rootY.current });
    }
  }, [rootHidden]);
  useLayoutEffect(() => {
    if (key !== null) {
      topY.current = 0;
    }
  }, [key]);
  // Out of the flow, it keeps showing the part that was in view.
  useLayoutEffect(() => {
    if (floating && layer.current) {
      layer.current.scrollTop = topY.current;
    }
  }, [floating]);

  useEffect(() => {
    if (!fresh) {
      return;
    }
    const timer = setTimeout(() => setFresh(false), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [fresh]);

  useEffect(() => {
    if (!leaving) {
      return;
    }
    const timer = setTimeout(() => setLeaving(null), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  return (
    <>
      <div hidden={rootHidden} className={rootHidden ? undefined : "contents"}>
        {root}
      </div>
      {shown && (
        <div
          key={shown.key}
          ref={layer}
          className={
            leaving
              ? "phone-layer phone-layer-out"
              : floating
                ? "phone-layer"
                : `flex min-h-dvh flex-col ${fresh && !lessMotion() ? "phone-layer-in" : ""}`
          }
        >
          <div className="flex min-h-dvh flex-col">{shown.node}</div>
          {edge && top && (
            <EdgeStrip
              layer={layer}
              start={() => setPeek(true)}
              done={(go) => (go ? back() : setPeek(false))}
            />
          )}
        </div>
      )}
    </>
  );
}

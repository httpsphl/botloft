// What a mascot's body shows its agent doing (spec 44.4). An agent often
// runs several tools a second and thinks for a moment between them; a body
// that followed each would twitch and swap what it holds all the time. So
// the body stays with a task for a while, and goes back to thinking only
// when the agent has been at it for longer than the pause between two
// tools. The badge by the head (MascotBadge.tsx) still shows every change.

import { useEffect, useRef, useState } from "react";
import type { Doing } from "./doing";

/** The least a task stays. */
export const TASK_MS = 2600;
/** How long an agent thinks before its body does. */
export const THINK_MS = 2200;

/** How long until `next` may take the place of a task shown for `shownFor` milliseconds. */
export function waitFor(next: Doing, shownFor: number): number {
  return Math.max(0, TASK_MS - shownFor, next === "think" ? THINK_MS : 0);
}

/** `doing`, held steady. Starting and stopping work show at once. */
export function useSteadyDoing(doing: Doing | null): Doing | null {
  const [shown, setShown] = useState(doing);
  // A task it shows up with stays its time too.
  const since = useRef(doing === null ? 0 : performance.now());
  useEffect(() => {
    if (doing === shown) return;
    const show = () => {
      since.current = performance.now();
      setShown(doing);
    };
    if (doing === null || shown === null) {
      show();
      return;
    }
    const timer = setTimeout(show, waitFor(doing, performance.now() - since.current));
    return () => clearTimeout(timer);
  }, [doing, shown]);
  return shown;
}

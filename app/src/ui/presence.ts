// Leaving, not vanishing (spec 15.3): a menu, a picker or a notice that
// closes stays a moment, marked `data-leaving`, while it goes the way it
// came, faster (motion-exit.css). Where nothing animates (tests), it goes
// at once; with less motion, its animation is instant and it waits unseen.

import { useEffect, useState } from "react";

/** How long something stays while it leaves: `--dur-fast`. */
export const EXIT_MS = 150;

/** Whether this page runs animations at all (jsdom, in tests, does not). */
export function animates(): boolean {
  return typeof document !== "undefined" && typeof document.body.getAnimations === "function";
}

/**
 * Keeps something on the page while `open`, and for its exit after.
 * `shown` says to render it, `leaving` that it is on its way out: render it
 * with `data-leaving` and `inert` then.
 */
export function usePresence(open: boolean, ms = EXIT_MS): { shown: boolean; leaving: boolean } {
  const [lingering, setLingering] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Closing starts the exit in the same render, so it never blinks out.
  if (wasOpen !== open) {
    setWasOpen(open);
    setLingering(!open && animates());
  }
  useEffect(() => {
    if (!lingering) {
      return;
    }
    const gone = setTimeout(() => setLingering(false), ms);
    return () => clearTimeout(gone);
  }, [lingering, ms]);
  return { shown: open || lingering, leaving: !open && lingering };
}

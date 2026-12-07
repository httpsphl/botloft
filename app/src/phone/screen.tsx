// The frame every phone screen sits in, and the little things they share.

import { useEffect, useRef } from "react";

/** Safari on an iPhone gives notices only to a page on the Home Screen. */
export function needsHomeScreen(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone && !window.matchMedia?.("(display-mode: standalone)").matches;
}

/**
 * The phone's own back gesture (or button) closes what was opened, instead
 * of leaving the app: opening pushes one step of history, and going back
 * pops it. Closing from the page takes the step back too.
 */
export function useBackGesture(open: boolean, back: () => void) {
  const pushed = useRef(false);
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (open && !pushed.current) {
      history.pushState({ botloft: true }, "");
      pushed.current = true;
    } else if (!open && pushed.current) {
      pushed.current = false;
      history.back();
    }
  }, [open]);
  useEffect(() => {
    const onPop = () => {
      if (pushed.current) {
        pushed.current = false;
        latest.current();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {children}
    </main>
  );
}

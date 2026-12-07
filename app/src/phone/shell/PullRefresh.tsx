// Pulling the page down from its top asks the computer for everything again
// (spec 28.7), as on any app; the browser's own pull is off (phone.css).

import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";

/** How far the circle comes down before letting go updates. */
const FAR = 72;
/** The circle stays at least this long, so the update is seen. */
const SHOW_MS = 600;

export function PullRefresh({ refresh, on }: { refresh(): Promise<void>; on: boolean }) {
  const t = useT().phone.shell;
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const latest = useRef({ refresh, busy });
  latest.current = { refresh, busy };

  useEffect(() => {
    if (!on) {
      return;
    }
    let start: number | null = null;
    let now = 0;
    const down = (event: TouchEvent) => {
      const touch = event.touches[0];
      start = window.scrollY <= 0 && !latest.current.busy && touch ? touch.clientY : null;
      now = 0;
    };
    const move = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (start === null || !touch) {
        return;
      }
      const dy = touch.clientY - start;
      if (dy <= 0 || window.scrollY > 0) {
        if (now > 0) {
          now = 0;
          setPull(0);
        }
        return;
      }
      // The page itself does not move while it is pulled.
      event.preventDefault();
      now = Math.min(FAR * 1.4, dy * 0.5);
      setPull(now);
    };
    const up = () => {
      if (start === null) {
        return;
      }
      start = null;
      if (now < FAR) {
        setPull(0);
        return;
      }
      setBusy(true);
      setPull(FAR);
      const shown = new Promise((done) => setTimeout(done, SHOW_MS));
      void Promise.all([latest.current.refresh().catch(() => {}), shown]).then(() => {
        setBusy(false);
        setPull(0);
      });
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, [on]);

  if (pull === 0 && !busy) {
    return null;
  }
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-30 flex justify-center"
      style={{ transform: `translateY(${pull - 40}px)` }}
    >
      <span
        aria-hidden
        className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-panel text-ink shadow-lift"
      >
        <RefreshCw
          size={18}
          className={busy ? "animate-spin" : undefined}
          style={busy ? undefined : { transform: `rotate(${(pull / FAR) * 270}deg)` }}
        />
      </span>
      <span role="status" className="sr-only">
        {busy ? t.refreshing : ""}
      </span>
    </div>
  );
}

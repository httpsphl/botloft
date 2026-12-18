// What is left until a moment, told again every second while any is: the
// countdown of a wait (spec 7.11). Each line that counts keeps its own
// clock, so a second that passes draws that line again and nothing else.

import { useEffect, useState } from "react";

/** The ms left until `until`; 0 or less once it passed, and 0 with no moment. */
export function useLeft(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at >= until) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : until - now;
}

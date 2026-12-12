// What closing the window does (spec 15.1): with the icon near the clock,
// the window only hides; otherwise Botloft closes and the bots keep
// working in the background, or, if the owner chose so in Settings
// (`prefs.whenClosed`), stop until it opens again. With a server chosen,
// the agents run there, and closing never stops anything (spec 42.6).

import { useEffect } from "react";
import type { Host } from "../lib/host";
import { prefs } from "./prefs";
import { server } from "./server";
import { trayShown } from "./tray";
import { markHidden } from "./visibility";

/**
 * What runs as the window closes: stops the bots, when the owner chose so,
 * or only hides it near the clock ("stay"). The window hides first, since
 * stopping takes a moment; if it fails, it closes all the same. Also the
 * rule of the screen of a window that broke (CrashScreen.tsx), where the
 * hook below is gone.
 */
export async function beforeClose(
  host: Pick<Host, "window" | "stopDaemon">,
): Promise<"close" | "stay"> {
  if (prefs.whenClosed.get() === "stop" && !server.get()) {
    await host.window.hide().catch(() => {});
    await host.stopDaemon().catch(() => {});
    return "close";
  }
  if (trayShown()) {
    await host.window.hide().catch(() => {});
    markHidden(true);
    return "stay";
  }
  return "close";
}

export function useCloseBehavior(host: Host): void {
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    host.window
      .onCloseRequested(() => beforeClose(host))
      .then(
        (unsubscribe) => {
          if (alive) {
            off = unsubscribe;
          } else {
            unsubscribe();
          }
        },
        () => {},
      );
    return () => {
      alive = false;
      off?.();
    };
  }, [host]);
}

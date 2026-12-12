// What a bot does on the owner's desktop, live (spec 24.9): its state and
// the picture of the window it is using, while its panel is open.

import { useCallback, useEffect, useState } from "react";
import type { BotId, DesktopFrame, DesktopState } from "../../lib/protocol.gen";
import { isConnectionLost, isOnAServer, isUnknownMethod } from "../../lib/rpcErrors";
import { useApi } from "../../store/context";

export interface DesktopView {
  /** `null` until the daemon answers. */
  state: DesktopState | null;
  frame: DesktopFrame | null;
  /** Why the watch failed (spec 15.3); `null` while it works or when there is no desktop. */
  error: unknown | null;
  /** Starts the watch again. */
  retry(): void;
}

const EMPTY = { state: null, frame: null };

export function useDesktopView(botId: BotId): DesktopView {
  const api = useApi();
  const [view, setView] = useState<{ state: DesktopState | null; frame: DesktopFrame | null }>(
    EMPTY,
  );
  const [error, setError] = useState<unknown | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The watch belongs to a connection: it starts with each one that opens.
  const [open, setOpen] = useState(() => api.connection().kind === "open");
  useEffect(() => api.onConnection((connection) => setOpen(connection.kind === "open")), [api]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another bot's desktop is not this one's
  useEffect(() => {
    setView(EMPTY);
    setError(null);
  }, [botId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` starts the watch again
  useEffect(() => {
    if (!open) {
      return;
    }
    let alive = true;
    setError(null);
    const stop = api.subscribe((event) => {
      if (event.name === "desktop.changed" && event.params.botId === botId) {
        setView((now) => ({ ...now, state: event.params }));
      }
      if (event.name === "desktop.frame" && event.params.botId === botId) {
        setView((now) => ({ ...now, frame: event.params }));
      }
    });
    api.call("desktop.watch", { botId }).then(
      // What arrived meanwhile is newer than the answer.
      (watched) =>
        alive &&
        setView((now) => ({
          state: now.state ?? watched.state,
          frame: now.frame ?? watched.frame,
        })),
      (failure: unknown) => {
        // A watch the lost connection cut starts again when it opens.
        if (!alive || isConnectionLost(failure)) {
          return;
        }
        if (isUnknownMethod(failure) || isOnAServer(failure)) {
          // No desktop here (an older Botloft, or a server): nothing to show.
          setView({
            state: { botId, window: null, action: null, at: null, stopped: false },
            frame: null,
          });
        } else {
          setError(failure);
        }
      },
    );
    return () => {
      alive = false;
      stop();
      api.call("desktop.unwatch").catch(() => {});
    };
  }, [api, botId, open, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...view, error, retry };
}

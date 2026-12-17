// What the owner does with one run of a routine (spec 20.9), in the list of
// runs and on the home: run it again and open its part of the chat.

import { useState } from "react";
import { useT } from "../../i18n";
import type { RoutineRun } from "../../lib/protocol.gen";
import { isGone } from "../../lib/rpcErrors";
import { useApi, useApp } from "../../store/context";
import { attempt, notify } from "../../ui/toast";

export function useRunActions() {
  const r = useT().routines;
  const api = useApi();
  const openAt = useApp((state) => state.openAt);
  const [asking, setAsking] = useState(false);
  return {
    /** A run was asked for and did not start yet: a second click would ask for another. */
    asking,
    /** Runs the routine now, with the signal `run` had, if one. */
    again: async (run: RoutineRun) => {
      setAsking(true);
      await attempt(r.failed.runNow, () => api.call("routines.runAgain", { runId: run.id }));
      setAsking(false);
    },
    /**
     * Opens the chat where the run began. `false` when that part of it was
     * deleted, or could not be read, with a notice that says so.
     */
    open: async (run: RoutineRun): Promise<boolean> => {
      let gone = false;
      const opened = await attempt(r.runs.openFailed, async () => {
        try {
          const place = await api.call("routines.findRun", { runId: run.id });
          openAt(place.botId, place.itemId, place.conversationId);
        } catch (error) {
          if (!isGone(error)) {
            throw error;
          }
          gone = true;
          notify(r.runs.chatGone);
        }
      });
      return opened && !gone;
    },
  };
}

// Saves the routine's form, and moves the routine when the place changed
// (spec 54.6). Going to the cloud, the agent's copy goes first: when that
// fails nothing was created. When only the last step fails, the routine is
// saved and stays on this computer, and trying again makes no second one.

import { useRef } from "react";
import type { Routine, RoutinePlace, RoutinesCreateParams } from "../../../lib/protocol.gen";
import { useApi, useApp } from "../../../store/context";

type Fields = RoutinesCreateParams;

export function useSaveRoutine(routine: Routine | undefined) {
  const api = useApi();
  const putRoutine = useApp((state) => state.putRoutine);
  const made = useRef<Routine | undefined>(routine);

  const save = async (
    { botId, ...fields }: Fields,
    place: RoutinePlace,
    /** Sends the agent's copy; missing when the routine does not move there. */
    sendCopy?: () => Promise<void>,
  ) => {
    await sendCopy?.();
    const put = (saved: Routine) => {
      made.current = saved;
      putRoutine(saved);
    };
    if (made.current?.cloud && place === "computer") {
      put(await api.call("routines.setPlace", { routineId: made.current.id, place }));
    }
    put(
      made.current
        ? await api.call("routines.update", { routineId: made.current.id, ...fields })
        : await api.call("routines.create", { botId, ...fields }),
    );
    if (sendCopy && made.current) {
      put(await api.call("routines.setPlace", { routineId: made.current.id, place }));
    }
  };
  return { save, saved: () => made.current };
}

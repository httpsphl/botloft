// A routine's past runs (`routines.runs`, spec 20.9), newest first, and
// every change after that: one that starts goes on top, one that ends
// changes in place.

import { useEffect } from "react";
import type { RoutineId, RoutineRun } from "../../lib/protocol.gen";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** How many runs it reads: the latest, enough to see a pattern. */
const LIMIT = 30;

export function useRoutineRuns(routineId: RoutineId): Read<RoutineRun[]> {
  const api = useApi();
  const read = useRead(() => api.call("routines.runs", { routineId, limit: LIMIT }), [routineId]);
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "routine.run" && event.params.routineId === routineId) {
          set((runs) => runs && put(runs, event.params));
        }
      }),
    [api, routineId, set],
  );
  return read;
}

function put(runs: RoutineRun[], run: RoutineRun): RoutineRun[] {
  return runs.some((each) => each.id === run.id)
    ? runs.map((each) => (each.id === run.id ? run : each))
    : [run, ...runs];
}

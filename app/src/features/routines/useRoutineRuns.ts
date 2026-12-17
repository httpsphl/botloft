// A routine's past runs (`routines.runs`, spec 20.9), newest first, and
// every change after that: one that starts goes on top, one that ends
// changes in place.

import { useEffect, useRef } from "react";
import type { RoutineId, RoutineRun } from "../../lib/protocol.gen";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** How many runs it reads: the latest, enough to see a pattern. */
const LIMIT = 30;

export function useRoutineRuns(routineId: RoutineId): Read<RoutineRun[]> {
  const api = useApi();
  // What changed while a read was on its way: its answer may be from before.
  const early = useRef<RoutineRun[]>([]);
  const read = useRead(async () => {
    const since: RoutineRun[] = [];
    early.current = since;
    const runs = await api.call("routines.runs", { routineId, limit: LIMIT });
    return since.splice(0).reduce((list, run) => put(list, run), runs);
  }, [routineId]);
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "routine.run" && event.params.routineId === routineId) {
          early.current.push(event.params);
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

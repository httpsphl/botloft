// The crews' order as the app shows it (spec 15.1), from the store.

import type { CrewId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

export function useCrewOrder(): readonly CrewId[] {
  return useApp((state) => state.crewOrder);
}

/** Arranges the crews, here and for every other app and the phone. */
export function useArrangeCrews(): (ids: CrewId[]) => void {
  return useApp((state) => state.arrangeCrews);
}

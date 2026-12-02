// The folded crews as the sidebar shows them (spec 15.1), from the store,
// which the daemon keeps (`collapsed.ts`).

import { useMemo } from "react";
import type { CrewId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

export function useCollapsed(crewId: CrewId): boolean {
  return useApp((state) => state.foldedCrews.includes(crewId));
}

export function useCollapsedSet(): ReadonlySet<CrewId> {
  const folded = useApp((state) => state.foldedCrews);
  return useMemo(() => new Set(folded), [folded]);
}

/** Folds or opens one crew, here at once and then on the daemon. */
export function useSetCollapsed(): (crewId: CrewId, collapsed: boolean) => void {
  const folded = useApp((state) => state.foldedCrews);
  const fold = useApp((state) => state.foldCrews);
  return (crewId, collapsed) => {
    if (folded.includes(crewId) !== collapsed) {
      fold(collapsed ? [...folded, crewId] : folded.filter((id) => id !== crewId));
    }
  };
}

/** Folds exactly these crews and opens the rest: every one, or none. */
export function useSetAllCollapsed(): (crewIds: CrewId[]) => void {
  return useApp((state) => state.foldCrews);
}

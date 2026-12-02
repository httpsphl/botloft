// The crew the Connections page opens on when another place sends the owner
// there (the crew's menu, spec 10.4): read when the page opens, then let go.

import { createStore } from "zustand/vanilla";
import type { CrewId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

const focus = createStore<{ crewId: CrewId | null }>(() => ({ crewId: null }));

export function linksFocus(): CrewId | null {
  return focus.getState().crewId;
}

export function clearLinksFocus(): void {
  focus.setState({ crewId: null });
}

/** Opens the Connections page, on one crew when given. */
export function useOpenLinks(): (crewId?: CrewId) => void {
  const openPage = useApp((state) => state.openPage);
  return (crewId) => {
    focus.setState({ crewId: crewId ?? null });
    openPage("links");
  };
}

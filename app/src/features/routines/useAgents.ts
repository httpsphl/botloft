// Every agent, crew by crew and then the assistants (spec 46.5): who a new
// routine may be for.

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { type AppState, crewList } from "../../store/app";
import { soloCrews } from "../../store/assistants";
import { useApp } from "../../store/context";

export const byCreation = (
  a: { createdAt: number; id: string },
  b: { createdAt: number; id: string },
) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** The owner's crews, then the assistants' hidden ones (spec 46.5). */
export const places = (state: AppState): Crew[] => [...crewList(state), ...soloCrews(state)];

export function useAgents(): Bot[] {
  // The store's own objects, so the selections stay equal between renders.
  const crews = useApp(useShallow(places));
  const bots = useApp(useShallow((state) => Object.values(state.bots)));
  return useMemo(
    () => crews.flatMap((crew) => bots.filter((bot) => bot.crewId === crew.id).sort(byCreation)),
    [crews, bots],
  );
}

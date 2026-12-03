// The places of the Connections map (spec 10.4): the owner's crews, in
// their order, and the assistants (spec 46), each alone in a hidden crew.

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { Bot, Crew, CrewId } from "../../lib/protocol.gen";
import { crewList } from "../../store/app";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { orderedCrews } from "../crews/crewOrder";
import { useCrewOrder } from "../crews/useCrewOrder";
import type { Places } from "./graph";

export interface MapPlaces extends Places {
  /** The crews on the ellipse, in the owner's order. */
  crews: Crew[];
  /** The assistants under it, with their hidden crews, oldest first. */
  solo: { crew: Crew; bot: Bot }[];
  /** Every place's crew by id, the hidden ones too. */
  all: Record<CrewId, Crew>;
}

export function usePlaces(): MapPlaces {
  const order = useCrewOrder();
  const listed = useApp(useShallow(crewList));
  const crewsById = useApp((state) => state.crews);
  const bots = useApp((state) => state.bots);
  return useMemo(() => {
    const crews = orderedCrews(listed, order).filter((crew) => crew.archivedAt === null);
    const solo: { crew: Crew; bot: Bot }[] = [];
    const assistants = new Map<CrewId, Bot>();
    for (const bot of Object.values(bots).sort((a, b) => a.createdAt - b.createdAt)) {
      const crew = crewsById[bot.crewId];
      if (bot.archivedAt === null && crew && isSolo(crew) && crew.archivedAt === null) {
        solo.push({ crew, bot });
        assistants.set(crew.id, bot);
      }
    }
    return { crews, solo, all: crewsById, bots, assistants };
  }, [listed, order, crewsById, bots]);
}

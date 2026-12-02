// The Connections page (spec 10.4): which crews and agents reach which, in
// which direction and since when, on a map; beside it, the line or crew
// chosen, or every link. Changing a link here is the same as the owner's
// "always" in a chat.

import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { CrewId, LinkEnd } from "../../lib/protocol.gen";
import { crewList } from "../../store/app";
import { useApp } from "../../store/context";
import { orderedCrews } from "../crews/crewOrder";
import { useCrewOrder } from "../crews/useCrewOrder";
import { AllLinks } from "./AllLinks";
import { CrewPanel } from "./CrewPanel";
import { clearLinksFocus, linksFocus } from "./focus";
import { type Chosen, crewOf, pairKey, pairsOf, withTalk } from "./graph";
import { LinkMap } from "./LinkMap";
import { PairPanel } from "./PairPanel";
import { crewEnd, useLinks } from "./useLinks";

export function LinksPage() {
  const words = useT().links;
  const { links, set } = useLinks();
  const order = useCrewOrder();
  const listed = useApp(useShallow(crewList));
  const bots = useApp((state) => state.bots);
  const crews = useMemo(
    () => orderedCrews(listed, order).filter((crew) => crew.archivedAt === null),
    [listed, order],
  );
  const counts = useMemo(() => {
    const counts: Record<CrewId, number> = {};
    for (const bot of Object.values(bots)) {
      if (bot.archivedAt === null) {
        counts[bot.crewId] = (counts[bot.crewId] ?? 0) + 1;
      }
    }
    return counts;
  }, [bots]);
  const pairs = useMemo(
    () => pairsOf(links ?? [], bots, new Set(crews.map((crew) => crew.id))),
    [links, bots, crews],
  );
  // Sent here from a crew's menu: that crew, chosen.
  const [chosen, setChosen] = useState<Chosen>(() => {
    const crewId = linksFocus();
    return crewId ? { kind: "crew", crewId } : null;
  });
  useEffect(() => clearLinksFocus(), []);
  // A line or crew that went away is no longer chosen.
  const pair = chosen?.kind === "pair" ? pairs.find((each) => each.key === chosen.key) : undefined;
  const crew =
    chosen?.kind === "crew" ? crews.find((each) => each.id === chosen.crewId) : undefined;
  const drawn = pairs.flatMap((each) => [...each.ab, ...each.ba]);
  const shown = (links ?? []).filter((link) => drawn.includes(link));

  /** Links `from` to `to` for talking, keeping its files, and opens the line. */
  const link = async (from: LinkEnd, to: LinkEnd) => {
    const a = crewOf(from, bots);
    const b = crewOf(to, bots);
    if (a && b && a !== b && (await set(from, to, withTalk(links ?? [], from, to)))) {
      setChosen({ kind: "pair", key: pairKey(a, b) });
    }
  };

  return (
    <section aria-label={words.title} className="flex min-h-0 flex-1 flex-col">
      <header className="px-5 pt-3.5 pb-3">
        <h1 className="font-semibold text-xl tracking-tight">{words.title}</h1>
        <p className="mt-0.5 text-muted text-sm">{words.intro}</p>
      </header>
      <div className="flex min-h-0 flex-1 border-line border-t">
        <LinkMap
          crews={crews}
          counts={counts}
          pairs={pairs}
          chosen={chosen}
          onChoose={setChosen}
          onLink={(from, to) => void link(crewEnd(from), crewEnd(to))}
        />
        <aside className="w-80 shrink-0 overflow-y-auto border-line border-l p-4">
          {links === null ? null : pair ? (
            <PairPanel pair={pair} set={set} onBack={() => setChosen(null)} />
          ) : crew ? (
            <CrewPanel
              crew={crew}
              crews={crews}
              pairs={pairs}
              onLink={(from, to) => void link(from, to)}
              onChoose={setChosen}
            />
          ) : (
            <AllLinks links={shown} onChoose={setChosen} />
          )}
        </aside>
      </div>
    </section>
  );
}

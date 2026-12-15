// The Connections page (spec 10.4): which crews, assistants (spec 46) and
// agents reach which, in which direction and since when, on a map; beside
// it, the line or place chosen, or every link. Changing a link here is the
// same as the owner's "always" in a chat.

import { useEffect, useMemo, useState } from "react";
import { useT } from "../../i18n";
import type { CrewId, LinkEnd } from "../../lib/protocol.gen";
import { LoadError } from "../../ui/LoadError";
import { AllLinks } from "./AllLinks";
import { CrewPanel } from "./CrewPanel";
import { clearLinksFocus, linksFocus } from "./focus";
import { type Chosen, crewOf, pairKey, pairsOf, placeEnd, withTalk } from "./graph";
import { LinkMap } from "./LinkMap";
import { PairPanel } from "./PairPanel";
import { useLinks } from "./useLinks";
import { usePlaces } from "./usePlaces";

export function LinksPage() {
  const words = useT().links;
  const { links, error, retry, set } = useLinks();
  const places = usePlaces();
  const counts = useMemo(() => {
    const counts: Record<CrewId, number> = {};
    for (const bot of Object.values(places.bots)) {
      if (bot.archivedAt === null) {
        counts[bot.crewId] = (counts[bot.crewId] ?? 0) + 1;
      }
    }
    return counts;
  }, [places.bots]);
  const pairs = useMemo(() => {
    const shown = new Set([
      ...places.crews.map((crew) => crew.id),
      ...places.solo.map(({ crew }) => crew.id),
    ]);
    return pairsOf(links ?? [], places.bots, shown);
  }, [links, places]);
  // Sent here from a crew's menu: that crew, chosen.
  const [chosen, setChosen] = useState<Chosen>(() => {
    const crewId = linksFocus();
    return crewId ? { kind: "crew", crewId } : null;
  });
  useEffect(() => clearLinksFocus(), []);
  // A line or place that went away is no longer chosen.
  const pair = chosen?.kind === "pair" ? pairs.find((each) => each.key === chosen.key) : undefined;
  const place =
    chosen?.kind === "crew"
      ? (places.crews.find((each) => each.id === chosen.crewId) ??
        places.solo.find(({ crew }) => crew.id === chosen.crewId)?.crew)
      : undefined;
  const drawn = pairs.flatMap((each) => [...each.ab, ...each.ba]);
  const shown = (links ?? []).filter((link) => drawn.includes(link));

  /** Links `from` to `to` for talking, keeping its files, and opens the line. */
  const link = async (from: LinkEnd, to: LinkEnd) => {
    // Unread, a link that exists would lose its files: no linking yet.
    if (links === null) {
      return;
    }
    const a = crewOf(from, places.bots);
    const b = crewOf(to, places.bots);
    if (a && b && a !== b && (await set(from, to, withTalk(links, from, to)))) {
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
          places={places}
          counts={counts}
          pairs={pairs}
          chosen={chosen}
          onChoose={setChosen}
          onLink={(from, to) => void link(placeEnd(from, places), placeEnd(to, places))}
        />
        <aside className="w-80 shrink-0 overflow-y-auto border-line border-l p-4">
          {links === null ? (
            error !== null && <LoadError title={words.loadFailed} error={error} onRetry={retry} />
          ) : pair ? (
            <PairPanel pair={pair} places={places} set={set} onBack={() => setChosen(null)} />
          ) : place ? (
            <CrewPanel
              crew={place}
              places={places}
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

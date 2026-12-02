// Every link of the map in the panel (spec 10.4), oldest first: who reaches
// whom, what for and since when. Each opens its line.

import { useT } from "../../i18n";
import { shortDate } from "../../lib/format";
import type { CrewLink } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { type Chosen, crewOf, pairKey } from "./graph";
import { endName, kindsText } from "./names";

export function AllLinks({
  links,
  onChoose,
}: {
  /** The links the map draws. */
  links: CrewLink[];
  onChoose(chosen: Chosen): void;
}) {
  const words = useT().links;
  const crews = useApp((state) => state.crews);
  const bots = useApp((state) => state.bots);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold text-base">{words.all(links.length)}</h2>
      {links.length === 0 ? (
        <p className="text-muted text-sm leading-relaxed">{words.empty}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {links.map((link) => {
            const from = crewOf(link.from, bots);
            const to = crewOf(link.to, bots);
            return (
              <li key={link.id}>
                <button
                  type="button"
                  disabled={!from || !to}
                  onClick={() => from && to && onChoose({ kind: "pair", key: pairKey(from, to) })}
                  className="w-full rounded-xl bg-bubble px-3 py-2 text-left text-xs transition-colors hover:bg-sunken"
                >
                  <span className="block font-medium">
                    {words.way(
                      endName(link.from, crews, bots, words),
                      endName(link.to, crews, bots, words),
                    )}
                  </span>
                  <span className="block text-muted">
                    {kindsText(link, words)} · {words.since(shortDate(link.createdAt))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-muted text-xs leading-relaxed">{words.pick}</p>
    </section>
  );
}

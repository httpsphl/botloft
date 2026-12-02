// One crew of the map in the panel (spec 10.4): the crews it talks to, the
// crews that reach it, each with what it lets through and since when, and
// "Link to…", which lets the whole crew talk to another one.

import { Plus } from "lucide-react";
import { useT } from "../../i18n";
import { shortDate } from "../../lib/format";
import type { Crew, CrewId, CrewLink } from "../../lib/protocol.gen";
import { Menu } from "../../ui/Menu";
import { CrewMark } from "../crews/CrewMark";
import { type Chosen, kindsOf, linksOfCrew, type Pair, pairKey, wholeOf } from "./graph";
import { kindsText } from "./names";
import { PanelHead } from "./PanelHead";
import { crewEnd, type Links } from "./useLinks";

export function CrewPanel({
  crew,
  crews,
  pairs,
  set,
  onChoose,
}: {
  crew: Crew;
  /** Every crew on the map, in the owner's order. */
  crews: Crew[];
  pairs: Pair[];
  set: Links["set"];
  onChoose(chosen: Chosen): void;
}) {
  const words = useT().links;
  const { out, in: into } = linksOfCrew(pairs, crew.id);
  const names = new Map(crews.map((each) => [each.id, each.name]));
  const linkable = crews.filter(
    (other) =>
      other.id !== crew.id && !out.some((each) => each.other === other.id && wholeOf(each.links)),
  );
  const linkTo = async (other: CrewId) => {
    const talk = { talk: true, read: false, edit: false };
    if (await set(crewEnd(crew.id), crewEnd(other), talk)) {
      onChoose({ kind: "pair", key: pairKey(crew.id, other) });
    }
  };
  const group = (title: string, rows: { other: CrewId; links: CrewLink[] }[]) => (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-medium text-sm">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-muted text-xs">{words.nobody}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {rows.map(({ other, links }) => {
            const since = Math.min(...links.map((link) => link.createdAt));
            return (
              <li key={other}>
                <button
                  type="button"
                  onClick={() => onChoose({ kind: "pair", key: pairKey(crew.id, other) })}
                  className="w-full rounded-xl bg-bubble px-3 py-2 text-left text-xs transition-colors hover:bg-sunken"
                >
                  <span className="block font-medium">{names.get(other) ?? ""}</span>
                  <span className="block text-muted">
                    {kindsText(kindsOf(links), words)} · {words.since(shortDate(since))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
  return (
    <div className="flex flex-col gap-5">
      <PanelHead
        title={crew.name}
        mark={<CrewMark crew={crew} size={24} />}
        onBack={() => onChoose(null)}
      />
      {linkable.length > 0 && (
        <div>
          <Menu
            label={words.linkToLabel(crew.name)}
            icon={Plus}
            text={words.linkTo}
            items={linkable.map((other) => ({
              id: other.id,
              label: other.name,
              onSelect: () => void linkTo(other.id),
            }))}
          />
        </div>
      )}
      {group(words.talksTo, out)}
      {group(words.heardBy, into)}
    </div>
  );
}

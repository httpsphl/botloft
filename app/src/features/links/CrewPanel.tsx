// One place of the map in the panel (spec 10.4): the places it talks to,
// those that reach it, each with what it lets through and since when, and
// "Link to…", which links the whole place to another one or to one agent.
// A crew's agents follow, each with its own "Link to…" to link it alone; an
// assistant (spec 46) is one agent already.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { shortDate } from "../../lib/format";
import type { Crew, CrewId, CrewLink, LinkEnd } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { BotAvatar } from "../bots/BotAvatar";
import { CrewMark } from "../crews/CrewMark";
import { type Chosen, kindsOf, linksOfCrew, type Pair, pairKey, placeEnd } from "./graph";
import { LinkPicker } from "./LinkPicker";
import { kindsText } from "./names";
import { PanelHead } from "./PanelHead";
import type { MapPlaces } from "./usePlaces";

export function CrewPanel({
  crew,
  places,
  pairs,
  onLink,
  onChoose,
}: {
  crew: Crew;
  places: MapPlaces;
  pairs: Pair[];
  /** Links `from` to `to` for talking and opens the line. */
  onLink(from: LinkEnd, to: LinkEnd): void;
  onChoose(chosen: Chosen): void;
}) {
  const words = useT().links;
  const assistant = places.assistants.get(crew.id);
  const agents = useApp(
    useShallow((state) => botsOf(state, crew.id).filter((bot) => bot.archivedAt === null)),
  );
  /** What is being linked, while the choice of where is open. */
  const [picking, setPicking] = useState<{ from: LinkEnd; name: string } | null>(null);
  const { out, in: into } = linksOfCrew(pairs, crew.id);
  const others = places.crews.length + places.solo.length > 1;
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
                  <span className="block font-medium">{places.all[other]?.name ?? ""}</span>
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
        mark={
          assistant ? (
            <BotAvatar color={assistant.color} size={24} botId={assistant.id} still />
          ) : (
            <CrewMark crew={crew} size={24} />
          )
        }
        onBack={() => onChoose(null)}
      />
      {others && (
        <div>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => setPicking({ from: placeEnd(crew.id, places), name: crew.name })}
          >
            {words.linkTo}
          </Button>
        </div>
      )}
      {group(words.talksTo, out)}
      {group(words.heardBy, into)}
      {!assistant && agents.length > 0 && others && (
        <section className="flex flex-col gap-1.5">
          <h3 className="font-medium text-sm">{words.members}</h3>
          <ul className="flex flex-col">
            {agents.map((bot) => (
              <li key={bot.id} className="flex items-center gap-2 py-0.5 pl-1">
                <span className="min-w-0 flex-1 truncate text-sm">{bot.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Plus}
                  label={words.pickTitle(bot.name)}
                  onClick={() =>
                    setPicking({ from: { kind: "bot", botId: bot.id }, name: bot.name })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {picking && (
        <LinkPicker
          title={words.pickTitle(picking.name)}
          places={places}
          own={crew.id}
          onPick={(to) => {
            setPicking(null);
            onLink(picking.from, to);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}

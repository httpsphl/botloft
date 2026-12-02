// One crew of the map in the panel (spec 10.4): the crews it talks to, the
// crews that reach it, each with what it lets through and since when, and
// "Link to…", which links the whole crew to another crew or to one agent.
// Its agents follow, each with its own "Link to…" to link it alone.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { shortDate } from "../../lib/format";
import type { Crew, CrewId, CrewLink, LinkEnd } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { CrewMark } from "../crews/CrewMark";
import { type Chosen, kindsOf, linksOfCrew, type Pair, pairKey } from "./graph";
import { LinkPicker } from "./LinkPicker";
import { kindsText } from "./names";
import { PanelHead } from "./PanelHead";
import { crewEnd } from "./useLinks";

export function CrewPanel({
  crew,
  crews,
  pairs,
  onLink,
  onChoose,
}: {
  crew: Crew;
  /** Every crew on the map, in the owner's order. */
  crews: Crew[];
  pairs: Pair[];
  /** Links `from` to `to` for talking and opens the line. */
  onLink(from: LinkEnd, to: LinkEnd): void;
  onChoose(chosen: Chosen): void;
}) {
  const words = useT().links;
  const agents = useApp(
    useShallow((state) => botsOf(state, crew.id).filter((bot) => bot.archivedAt === null)),
  );
  /** What is being linked, while the choice of where is open. */
  const [picking, setPicking] = useState<{ from: LinkEnd; name: string } | null>(null);
  const { out, in: into } = linksOfCrew(pairs, crew.id);
  const names = new Map(crews.map((each) => [each.id, each.name]));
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
      {crews.length > 1 && (
        <div>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => setPicking({ from: crewEnd(crew.id), name: crew.name })}
          >
            {words.linkTo}
          </Button>
        </div>
      )}
      {group(words.talksTo, out)}
      {group(words.heardBy, into)}
      {agents.length > 0 && crews.length > 1 && (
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
          crews={crews}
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

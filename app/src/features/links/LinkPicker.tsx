// What a crew or one agent links to (spec 10.4): every other crew, whole,
// and each of its agents, with a search. Choosing one links it for talking;
// the files stay two switches on the line.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Crew, CrewId, LinkEnd } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Dialog } from "../../ui/Dialog";
import { SearchField } from "../../ui/SearchField";
import { CrewMark } from "../crews/CrewMark";

const ROW = "w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-sunken";

export function LinkPicker({
  title,
  crews,
  own,
  onPick,
  onClose,
}: {
  title: string;
  /** Every crew on the map, in the owner's order. */
  crews: Crew[];
  /** The crew of what is being linked: not a choice. */
  own: CrewId | null;
  onPick(to: LinkEnd): void;
  onClose(): void;
}) {
  const words = useT().links;
  const bots = useApp((state) => state.bots);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLocaleLowerCase();
  const has = (text: string) => text.toLocaleLowerCase().includes(wanted);
  const groups = crews
    .filter((crew) => crew.id !== own)
    .map((crew) => {
      const agents = Object.values(bots)
        .filter((bot) => bot.crewId === crew.id && bot.archivedAt === null)
        .sort((a, b) => a.createdAt - b.createdAt);
      // A crew that matches shows all its agents; otherwise, those that do.
      const shown: Bot[] =
        !wanted || has(crew.name) ? agents : agents.filter((bot) => has(bot.name));
      return { crew, agents: shown, whole: !wanted || has(crew.name) };
    })
    .filter((group) => group.whole || group.agents.length > 0);

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <SearchField label={words.search} value={query} onChange={setQuery} />
        {groups.length === 0 ? (
          <p className="text-muted text-sm">{words.noMatch}</p>
        ) : (
          <ul className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto">
            {groups.map(({ crew, agents, whole }) => (
              <li key={crew.id}>
                <h3 className="mb-1 flex items-center gap-2 font-medium text-sm">
                  <CrewMark crew={crew} size={20} />
                  {crew.name}
                </h3>
                <ul className="flex flex-col">
                  {whole && (
                    <li>
                      <button
                        type="button"
                        className={ROW}
                        onClick={() => onPick({ kind: "crew", crewId: crew.id })}
                      >
                        {words.wholeCrew(crew.name)}
                      </button>
                    </li>
                  )}
                  {agents.map((bot) => (
                    <li key={bot.id}>
                      <button
                        type="button"
                        className={ROW}
                        onClick={() => onPick({ kind: "bot", botId: bot.id })}
                      >
                        {bot.name}
                        {bot.role && <span className="ml-2 text-muted text-xs">{bot.role}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

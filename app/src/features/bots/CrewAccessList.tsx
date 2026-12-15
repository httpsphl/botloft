// The other crews a bot may reach for good (spec 10.4), in its details:
// each crew, or one bot of it, with a button that takes it back. Read when
// shown and again when a request to reach a crew is answered.

import { useEffect } from "react";
import { useT } from "../../i18n";
import type { Bot, CrewAccess } from "../../lib/protocol.gen";
import { isGone, noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { LoadError } from "../../ui/LoadError";
import { CREW_ACCESS_TOOL } from "../chat/CrewAccessCard";
import { LinksElsewhere } from "../links/LinksElsewhere";
import { CrewAccessRow } from "../permissions/rows";

function useCrewAccess(botId: Bot["id"]) {
  const api = useApi();
  // A Botloft from before access to other crews, or an agent just removed,
  // has none.
  const read = useRead(() => api.call("crewAccess.list", { botId }), [api, botId], {
    none: noneOn<CrewAccess[]>([], isGone),
  });
  const { retry } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name !== "chat.item" || event.params.item.botId !== botId) {
          return;
        }
        const body = event.params.item.body;
        if (body.kind === "approval" && body.toolName === CREW_ACCESS_TOOL) {
          retry();
        }
      }),
    [api, botId, retry],
  );
  return read;
}

export function CrewAccessList({ bot }: { bot: Bot }) {
  const words = useT().bots.details;
  const { value: list, set: setList, error, retry } = useCrewAccess(bot.id);
  return (
    <div>
      <dt className="text-muted text-xs">{words.crews}</dt>
      <dd className="mt-1">
        {list === null && error !== null && (
          <LoadError title={words.crewsFailed} error={error} onRetry={retry} />
        )}
        {list !== null && list.length === 0 && (
          <p className="text-ink-soft text-xs leading-relaxed">{words.crewsNone(bot.name)}</p>
        )}
        {list !== null && list.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {list.map((access) => (
              <CrewAccessRow key={access.id} access={access} onRevoked={setList} />
            ))}
          </ul>
        )}
        {list !== null && (
          <div className="mt-1.5">
            <LinksElsewhere crewId={bot.crewId} />
          </div>
        )}
      </dd>
    </div>
  );
}

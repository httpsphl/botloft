// Everything the owner let each agent do (spec 15.1), read when shown and
// again, gathered over 200 ms, whenever a grant, a rule or a site changes
// or a request in a chat is answered: an answer may have saved something.

import { useEffect } from "react";
import type { Permissions } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

const EMPTY: Permissions = { desktop: [], sites: [], rules: [], crewAccess: [], chrome: [] };
const GATHER_MS = 200;

export function usePermissions(): Read<Permissions> {
  const api = useApi();
  // A Botloft from before this list has nothing to show.
  const read = useRead(() => api.call("permissions.list"), [api], { none: noneOn(EMPTY) });
  const { retry } = read;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(retry, GATHER_MS);
    };
    const stop = api.subscribe((event) => {
      if (
        event.name === "bot.desktop" ||
        event.name === "bot.rules" ||
        event.name === "bot.sites" ||
        event.name === "bot.chrome"
      ) {
        later();
      } else if (event.name === "chat.item") {
        const body = event.params.item.body;
        if (body.kind === "approval" && body.status !== "pending") {
          later();
        }
      }
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [api, retry]);
  return read;
}

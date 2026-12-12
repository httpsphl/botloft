// What the bot may see and use on the owner's desktop (spec 24.10): its
// grants, read when needed and kept current by `bot.desktop`.

import { useEffect } from "react";
import type { Bot, DesktopGrant } from "../../lib/protocol.gen";
import { isGone, noneOn } from "../../lib/rpcErrors";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

/** The bot's grants, read when shown and kept current by `bot.desktop`. */
export function useDesktopGrants(botId: Bot["id"]): Read<DesktopGrant[]> {
  const api = useApi();
  // A Botloft from before Desktop Use, or an agent just removed, has none.
  const read = useRead(() => api.call("desktop.grants", { botId }), [api, botId], {
    none: noneOn<DesktopGrant[]>([], isGone),
  });
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "bot.desktop" && event.params.botId === botId) {
          set(event.params.grants);
        }
      }),
    [api, botId, set],
  );
  return read;
}

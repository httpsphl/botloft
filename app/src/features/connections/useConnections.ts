// The owner's connected tools (spec 25): the list, who uses each and how
// they stand, read when shown and kept current by `mcp.servers` and
// `bot.mcp`.

import { useEffect } from "react";
import type { BotMcp, McpOverview } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

const NONE: McpOverview = { servers: [], bots: [] };

/** `value` is `null` until read; a Botloft from before tools has none. */
export function useConnections(): Read<McpOverview> {
  const api = useApi();
  const read = useRead(() => api.call("mcp.servers"), [api], { none: noneOn(NONE) });
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "mcp.servers") {
          set(event.params);
        } else if (event.name === "bot.mcp") {
          const bot = event.params;
          set((current) => (current ? withBot(current, bot) : current));
        }
      }),
    [api, set],
  );
  return read;
}

/** `bot` replaces what the overview says about that bot. */
function withBot(overview: McpOverview, bot: BotMcp): McpOverview {
  const others = overview.bots.filter((each) => each.botId !== bot.botId);
  return { ...overview, bots: bot.serverIds.length > 0 ? [...others, bot] : others };
}

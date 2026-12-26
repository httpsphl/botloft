// The fake daemon's usage (spec 8.7): each bot's tokens summed from the
// `turn` items of the fake chats, and the cost from `costParts`, a ledger
// like the daemon's `turn_costs` that tests and the dev seed fill.

import type { FakeBotloft, Handlers } from "./fake";
import { usedTokens } from "./format";
import type { AgentUsage, BotId, BotTokens, CostGroup, RoutineId } from "./protocol.gen";

/** One model's part of what a turn cost, at API prices in US dollars. */
export interface FakeCostPart {
  botId: BotId;
  at: number;
  /** `null` when the model's price is not known. */
  cost: number | null;
  model: string | null;
  routineId: RoutineId | null;
}

/** `2026-11-14`, the local day of `at`, as the daemon writes it. */
function dayOf(at: number): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

type Usage = "usage.tokens" | "usage.costs" | "usage.plans";

/** `usage.plans`: what the engines say when asked, of the ones in use. */
function plansOf(fake: FakeBotloft): AgentUsage[] {
  const { usage, agentUsage, enabledAgents } = fake.system;
  const claude: AgentUsage[] = usage ? [{ agent: "claude", plan: null, usage }] : [];
  const bots = [...fake.bots.values()].filter((bot) => bot.archivedAt === null);
  return (fake.plans ?? [...claude, ...agentUsage]).filter(
    ({ agent, usage: { windows } }) =>
      windows.length > 0 &&
      (enabledAgents.includes(agent) || bots.some((bot) => bot.agent === agent)),
  );
}

export function usageHandlers(fake: FakeBotloft): Pick<Handlers, Usage> {
  const parts = (since: number) => fake.costParts.filter((part) => part.at >= since);
  const entry = (byBot: Map<BotId, BotTokens>, botId: BotId): BotTokens => {
    let found = byBot.get(botId);
    if (!found) {
      const bot = fake.bot(botId, false);
      found = {
        botId: bot.id,
        name: bot.name,
        color: bot.color,
        crew: fake.crew(bot.crewId, false).name,
        archived: bot.archivedAt !== null,
        turns: 0,
        tokens: { input: 0, cacheWrite: 0, reloaded: 0, cacheRead: 0, output: 0 },
        // A bot on Claude always has a price; the other engines give none.
        cost: bot.agent === "claude" ? 0 : null,
        unpriced: false,
      };
      byBot.set(botId, found);
    }
    return found;
  };
  return {
    "usage.plans": () => plansOf(fake),
    "usage.tokens": ({ since }) => {
      const byBot = new Map<BotId, BotTokens>();
      for (const item of fake.chat.items) {
        if (item.body.kind !== "turn" || !item.body.tokens || item.createdAt < since) {
          continue;
        }
        const bot = entry(byBot, item.botId);
        const { input, cacheWrite, reloaded, cacheRead, output } = item.body.tokens;
        bot.turns += 1;
        bot.tokens = {
          input: bot.tokens.input + input,
          cacheWrite: bot.tokens.cacheWrite + cacheWrite,
          reloaded: bot.tokens.reloaded + reloaded,
          cacheRead: bot.tokens.cacheRead + cacheRead,
          output: bot.tokens.output + output,
        };
      }
      for (const part of parts(since)) {
        const bot = entry(byBot, part.botId);
        bot.cost = (bot.cost ?? 0) + (part.cost ?? 0);
        bot.unpriced ||= part.cost === null;
      }
      return [...byBot.values()].sort(
        (a, b) =>
          Number(a.cost === null) - Number(b.cost === null) ||
          (b.cost ?? 0) - (a.cost ?? 0) ||
          usedTokens(b.tokens) - usedTokens(a.tokens) ||
          a.name.localeCompare(b.name) ||
          a.crew.localeCompare(b.crew),
      );
    },
    "usage.costs": ({ since, by }) => {
      const groups = new Map<string, CostGroup>();
      for (const part of parts(since)) {
        const key =
          by === "model"
            ? (part.model ?? "")
            : by === "day"
              ? dayOf(part.at)
              : (part.routineId ?? "");
        let group = groups.get(key);
        if (!group) {
          group = { key, cost: 0, unpriced: false };
          const routine =
            by === "routine" && part.routineId
              ? fake.routines.routines.get(part.routineId)
              : undefined;
          if (routine) {
            const bot = fake.bot(routine.botId, false);
            group = { ...group, name: routine.name, botName: bot.name, color: bot.color };
          }
          groups.set(key, group);
        }
        group.cost += part.cost ?? 0;
        group.unpriced ||= part.cost === null;
      }
      const list = [...groups.values()];
      return by === "day"
        ? list.sort((a, b) => b.key.localeCompare(a.key))
        : list.sort((a, b) => b.cost - a.cost || a.key.localeCompare(b.key));
    },
  };
}

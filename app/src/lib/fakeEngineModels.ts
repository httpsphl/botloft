// The fake daemon's Codex and Antigravity models (spec 53.8): each engine's
// list, the model its agents are on, and the news of a later one of the
// same family, by the daemon's rules.

import type { FakeBotloft } from "./fake";
import type { AgentKind, AgentModel, Bot, BotId, ModelNews } from "./protocol.gen";

type Engine = Exclude<AgentKind, "claude">;

/** "gpt-6.2-sol" is "gpt-sol" at [6, 2]. */
function line(id: string): { family: string; version: number[] } | null {
  const parts = id.split("-");
  const isNumber = (part: string) => /^\d{1,3}(\.\d{1,3})*$/.test(part);
  const start = parts.findIndex(isNumber);
  if (start < 0) {
    return null;
  }
  const after = parts.slice(start).findIndex((part) => !isNumber(part));
  const end = after < 0 ? parts.length : start + after;
  return {
    family: parts.filter((part) => !/^[\d.]+$/.test(part)).join("-"),
    version: parts.slice(start, end).flatMap((part) => part.split(".").map(Number)),
  };
}

function later(one: number[], other: number[]): boolean {
  const at = one.findIndex((number, index) => number !== (other[index] ?? 0));
  return at >= 0 && (one[at] ?? 0) > (other[at] ?? 0);
}

export class FakeEngineModels {
  /** What each engine lists. */
  private readonly listed: Record<Engine, AgentModel[]> = {
    codex: [
      { id: "gpt-6-luna", name: "GPT-6-Luna" },
      { id: "gpt-5.6-luna", name: "GPT-5.6-Luna" },
    ],
    agy: [
      { id: "gemini-3.8-flash-low", name: "Gemini 3.8 Flash (Low)" },
      { id: "gemini-3.8-flash-high", name: "Gemini 3.8 Flash (High)" },
    ],
  };
  private readonly declined = new Map<BotId, string>();
  /** Why the last update of Codex did not work. */
  updateError: string | null = null;

  constructor(
    private readonly fake: FakeBotloft,
    private readonly tell: () => void,
  ) {}

  /** The engine listed these; nobody moves. */
  set(agent: Engine, models: AgentModel[]): void {
    this.listed[agent] = models;
    this.tell();
  }

  /** The last update of Codex failed, saying `error`, or worked. */
  updated(error: string | null): void {
    this.updateError = error;
    this.tell();
  }

  list(agent: AgentKind): AgentModel[] {
    return agent === "claude" ? [] : this.listed[agent];
  }

  /** The owner picked `model`, or the engine's default (`null`). */
  chosen(bot: Bot, model: string | null): void {
    bot.agentModel = model;
    bot.modelVersion = null;
    bot.modelInUse = null;
    const seen = model === null ? undefined : this.newer(bot.agent, model);
    if (seen) {
      this.declined.set(bot.id, seen.id);
    } else {
      this.declined.delete(bot.id);
    }
    this.tell();
  }

  answer(agent: AgentKind, id: string, botIds: BotId[]): void {
    const asked = this.news().find((news) => news.agent === agent && news.id === id);
    for (const { botId } of asked?.bots ?? []) {
      if (!botIds.includes(botId)) {
        this.declined.set(botId, id);
        continue;
      }
      const bot = this.fake.bot(botId);
      if (bot.agentModel === null) {
        bot.modelVersion = id;
      } else {
        bot.agentModel = id;
      }
      bot.effortDefault = null;
      this.fake.changedBot(bot);
    }
  }

  news(): ModelNews[] {
    const news: ModelNews[] = [];
    for (const bot of this.fake.bots.values()) {
      const from = bot.agentModel ?? bot.modelVersion;
      if (bot.agent === "claude" || bot.archivedAt !== null || !from) {
        continue;
      }
      const to = this.newer(bot.agent, from);
      if (!to || this.declined.get(bot.id) === to.id) {
        continue;
      }
      const fromName = this.list(bot.agent).find((model) => model.id === from)?.name ?? null;
      const about = { botId: bot.id, from, fromName };
      const found = news.find((each) => each.agent === bot.agent && each.id === to.id);
      if (found) {
        found.bots.push(about);
      } else {
        news.push({ agent: bot.agent, id: to.id, name: to.name, newer: true, bots: [about] });
      }
    }
    return news;
  }

  /** The newest of the family `id` is of, when it is later than `id`. */
  private newer(agent: AgentKind, id: string): AgentModel | undefined {
    const from = line(id);
    let newest = from?.version;
    let found: AgentModel | undefined;
    for (const model of this.list(agent)) {
      const to = line(model.id);
      if (to && newest && to.family === from?.family && later(to.version, newest)) {
        newest = to.version;
        found = model;
      }
    }
    return found;
  }
}

// The fake daemon's Codex and Antigravity models (spec 53.8): each engine's
// list, the model its agents are on, and the news of a later one of the
// same family, by the daemon's rules.

import type { FakeBotloft } from "./fake";
import { isLater, modelLine } from "./modelLine";
import type { AgentKind, AgentModel, Bot, BotId, EngineModels, ModelNews } from "./protocol.gen";

type Engine = Exclude<AgentKind, "claude">;

export class FakeEngineModels {
  /** What each engine lists. */
  private readonly listed: Record<Engine, AgentModel[]> = {
    codex: [
      {
        id: "gpt-6-luna",
        name: "GPT-6-Luna",
        description: "Fast and affordable model for easier tasks.",
        efforts: ["low", "medium", "high", "xhigh", "max"],
        effort: "medium",
      },
      {
        id: "gpt-5.6-luna",
        name: "GPT-5.6-Luna",
        description: "Older fast and efficient model.",
        efforts: ["low", "medium", "high"],
        effort: "low",
      },
    ],
    agy: [
      {
        id: "gemini-3.8-flash-low",
        name: "Gemini 3.8 Flash (Low)",
        efforts: [],
        effort: null,
        description: null,
      },
      {
        id: "gemini-3.8-flash-high",
        name: "Gemini 3.8 Flash (High)",
        efforts: [],
        effort: null,
        description: null,
      },
      {
        id: "gemini-3.8-orchestrator",
        name: "Orchestrator (Flash)",
        efforts: [],
        effort: null,
        description: null,
      },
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

  /** What the app is told without asking: the last list of each. */
  lists(): EngineModels[] {
    return (["codex", "agy"] as const)
      .filter((agent) => this.listed[agent].length > 0)
      .map((agent) => ({ agent, models: this.listed[agent] }));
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
    const from = modelLine(id);
    let newest = from?.version;
    let found: AgentModel | undefined;
    for (const model of this.list(agent)) {
      const to = modelLine(model.id);
      if (to && newest && to.family === from?.family && isLater(to.version, newest)) {
        newest = to.version;
        found = model;
      }
    }
    return found;
  }
}

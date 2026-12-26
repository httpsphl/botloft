// The fake daemon's Claude models (spec 53): the list a test or the preview
// sets, the version each bot is held at, and the news of a newer one, by
// the daemon's rules.

import type { FakeBotloft, Handlers } from "./fake";
import { FakeEngineModels } from "./fakeEngineModels";
import { modelFamily } from "./models";
import type { Bot, BotId, BotModel, ClaudeModel, ClaudeModels, ModelNews } from "./protocol.gen";

export class FakeModels {
  /** What Claude Code lists; nothing read yet by default. */
  private listed: ClaudeModel[] = [];
  private updateError: string | null = null;
  private readonly declined = new Map<BotId, string>();
  /** Codex's and Antigravity's. */
  readonly engines: FakeEngineModels;

  constructor(private readonly fake: FakeBotloft) {
    this.engines = new FakeEngineModels(fake, () => this.tell());
  }

  /**
   * A reading of the list. The first holds each bot at what its choice runs
   * on; a later one moves nobody.
   */
  set(models: ClaudeModel[]): void {
    this.listed = models;
    for (const bot of this.fake.bots.values()) {
      if (bot.agent === "claude") {
        bot.modelVersion ??= this.standsFor(bot.model);
      }
    }
    this.tell();
  }

  /** The last update of Claude Code failed, saying `error`, or worked. */
  updated(error: string | null): void {
    this.updateError = error;
    this.tell();
  }

  /** The version a choice runs on today; `null` for a version itself. */
  standsFor(model: BotModel): string | null {
    const id = this.listed.find((listed) => listed.value === model)?.id ?? null;
    return id === model ? null : id;
  }

  /** The owner chose `model`: what was declined before no longer counts. */
  chosen(bot: Bot, model: BotModel): void {
    bot.model = model;
    bot.modelVersion = this.standsFor(model);
    this.declined.delete(bot.id);
    this.tell();
  }

  now(): ClaudeModels {
    return {
      models: this.listed,
      checkedAt: this.listed.length > 0 ? this.fake.now : null,
      news: [...this.news(), ...this.engines.news()],
      updateError: this.updateError,
      codexUpdateError: this.engines.updateError,
      engines: this.engines.lists(),
    };
  }

  handlers(): Pick<Handlers, "models.list" | "models.answer" | "agents.models"> {
    return {
      "agents.models": ({ agent }) => this.engines.list(agent),
      "models.list": () => this.now(),
      "models.answer": ({ agent, id, botIds }) => {
        if (agent !== "claude") {
          this.engines.answer(agent, id, botIds);
          this.tell();
          return this.now();
        }
        const asked = this.news().find((news) => news.id === id);
        for (const { botId } of asked?.bots ?? []) {
          if (!botIds.includes(botId)) {
            this.declined.set(botId, id);
            continue;
          }
          const bot = this.fake.bot(botId);
          bot.modelVersion = id;
          bot.effortDefault = null;
          this.fake.changedBot(bot);
        }
        this.tell();
        return this.now();
      },
    };
  }

  private news(): ModelNews[] {
    const news: ModelNews[] = [];
    for (const bot of this.fake.bots.values()) {
      const from = bot.modelVersion;
      const id = this.standsFor(bot.model);
      const old = bot.archivedAt !== null || this.declined.get(bot.id) === id;
      if (!from || !id || from === id || old) {
        continue;
      }
      const newer = modelFamily(from) === modelFamily(id);
      const found = news.find((each) => each.id === id);
      if (found) {
        found.newer ||= newer;
        found.bots.push({ botId: bot.id, from, fromName: null });
      } else {
        const bots = [{ botId: bot.id, from, fromName: null }];
        news.push({ agent: "claude", id, name: null, newer, bots });
      }
    }
    return news;
  }

  private tell(): void {
    this.fake.emit({ name: "models.changed", params: this.now() });
  }
}

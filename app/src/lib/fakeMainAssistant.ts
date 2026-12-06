// The fake daemon's main assistant (spec 49.1): one active assistant the
// owner chose, told to every app, and none once it stops being one.

import type { FakeBotloft, Handlers } from "./fake";
import { checkName, conflict, invalid } from "./fakeRules";
import type { BotId } from "./protocol.gen";

export type MainMethods = "assistants.main" | "assistants.setMain" | "assistants.meet";

/** `Crew.system` of an assistant's hidden crew (`fakeAssistants.ts` imports this file). */
const SOLO = "solo";

export function mainAssistantHandlers(fake: FakeBotloft): Pick<Handlers, MainMethods> {
  return {
    "assistants.main": () => ({ botId: fake.mainAssistantId }),
    "assistants.setMain": ({ botId }) => {
      if (botId !== null) {
        const bot = fake.bot(botId);
        if (fake.crew(bot.crewId).system !== SOLO) {
          throw invalid(`${bot.name} works in a crew: only an assistant can be the main one`);
        }
      }
      const previous = fake.mainAssistantId;
      fake.mainAssistantId = botId;
      const main = { botId };
      fake.emit({ name: "assistants.mainChanged", params: main });
      // Its news feed stops with it, told after, as the daemon does.
      if (previous !== null && previous !== botId) {
        fake.posts.stopFeed(previous);
      }
      // One that never talked opens with its welcome (spec 49.2).
      if (botId !== null && !fake.chat.items.some((item) => item.botId === botId)) {
        fake.chat.add(botId, {
          kind: "notice",
          level: "info",
          code: "welcome",
          text: "Welcome. Choose what to call your assistant, or just write to it.",
        });
      }
      return main;
    },
    "assistants.meet": ({ botId, name }) => {
      if (fake.mainAssistantId !== botId) {
        throw invalid("only the main assistant has a welcome");
      }
      const newest = fake.chat.items.filter((item) => item.botId === botId).at(-1)?.body;
      if (newest?.kind !== "notice" || newest.code !== "welcome") {
        throw conflict("the welcome was answered already");
      }
      const bot = fake.bot(botId);
      bot.name = checkName(name);
      bot.handle = fake.handle(bot.name, bot.crewId, botId);
      const crew = fake.crew(bot.crewId);
      if (crew.name !== bot.name) {
        crew.name = bot.name;
        fake.changedCrew(crew);
      }
      const changed = fake.changedBot(bot);
      fake.conversation.record({
        id: fake.id("msg"),
        crewId: bot.crewId,
        fromKind: "system",
        fromBotId: null,
        toBotId: botId,
        kind: "system",
        body: `They chose to call you ${bot.name}. Greet them, then ask one question with ask_owner.`,
        taskId: null,
        routineId: null,
        questionId: null,
        replyTo: null,
        attachments: [],
        createdAt: fake.now,
      });
      return changed;
    },
  };
}

/** `botId` was archived, deleted or moved into a crew: it is the main one no more. */
export function leftMain(fake: FakeBotloft, botId: BotId): void {
  if (fake.mainAssistantId === botId) {
    fake.mainAssistantId = null;
    fake.posts.stopFeed(botId);
    fake.emit({ name: "assistants.mainChanged", params: { botId: null } });
  }
}

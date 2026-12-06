// The fake daemon's main assistant (spec 49.1): one active assistant the
// owner chose, told to every app, and none once it stops being one.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import type { BotId } from "./protocol.gen";

export type MainMethods = "assistants.main" | "assistants.setMain";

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
      fake.mainAssistantId = botId;
      const main = { botId };
      fake.emit({ name: "assistants.mainChanged", params: main });
      return main;
    },
  };
}

/** `botId` was archived, deleted or moved into a crew: it is the main one no more. */
export function leftMain(fake: FakeBotloft, botId: BotId): void {
  if (fake.mainAssistantId === botId) {
    fake.mainAssistantId = null;
    fake.emit({ name: "assistants.mainChanged", params: { botId: null } });
  }
}

// The fake daemon's toys (spec 44): the owner picks an agent's shape and
// what it wears, or what a crew wears. The crown is the chief's alone, and
// the Maker stays the white flame.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import type { Wear } from "./protocol.gen";

export type MascotMethods = "bots.setMascot" | "crews.setWear";

function refuseCrown(wear: Wear | null): void {
  if (wear?.hat === "crown") {
    throw invalid("the crown is the chief's, who wears it by itself");
  }
}

export function mascotHandlers(fake: FakeBotloft): Pick<Handlers, MascotMethods> {
  return {
    "bots.setMascot": ({ botId, shape, wear }) => {
      refuseCrown(wear);
      const bot = fake.bot(botId);
      if (fake.crew(bot.crewId).system === "maker") {
        throw invalid("the Maker stays the white flame");
      }
      bot.shape = shape;
      bot.wear = wear;
      return fake.changedBot(bot);
    },
    "crews.setWear": ({ crewId, wear }) => {
      refuseCrown(wear);
      const crew = fake.crew(crewId);
      if (crew.system === "maker") {
        throw invalid("the Maker stays the white flame");
      }
      crew.wear = wear;
      return fake.changedCrew(crew);
    },
  };
}

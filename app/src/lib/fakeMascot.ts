// The fake daemon's toys (spec 44): the owner picks an agent's shape and
// what it wears, or what a crew wears, and paints a crew with its logo's
// colors. The crown is the chief's alone, and the Maker stays the white
// flame.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import { paintedColors } from "./logoColors";
import { AVATAR_PALETTE, RpcErrorCode, type Wear } from "./protocol.gen";
import { RpcError } from "./rpc";

export type MascotMethods = "bots.setMascot" | "crews.setWear" | "crews.paintAgents";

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
    "crews.paintAgents": ({ crewId, colors: from }) => {
      const crew = fake.crew(crewId);
      if (crew.system === "maker") {
        throw invalid("the Maker stays the white flame");
      }
      const palette = from === "logo" ? (crew.logo?.palette ?? []) : AVATAR_PALETTE;
      if (palette.length === 0) {
        throw new RpcError(
          RpcErrorCode.validation,
          "the crew's logo has no colors to give: add a logo with colors",
          "logo_no_colors",
        );
      }
      const bots = fake.activeBots(crewId);
      const colors = paintedColors(crew, palette, bots);
      return bots.flatMap((bot) => {
        const color = colors.get(bot.id);
        if (!color || color === bot.color) return [];
        bot.color = color;
        return [fake.changedBot(bot)];
      });
    },
  };
}

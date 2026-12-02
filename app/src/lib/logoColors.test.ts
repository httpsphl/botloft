import { describe, expect, test } from "vitest";
import { FakeBotloft } from "./fake";
import { logoColorFor, paintedColors } from "./logoColors";
import type { BotShape } from "./protocol.gen";

const BLUE = "#3B78E7";
const ORANGE = "#F28C38";
const crew = { logo: { tone: "dark" as const, updatedAt: 1, palette: [BLUE, ORANGE] } };

const agent = (id: string, shape: BotShape, color: string, createdAt = 1) => ({
  id,
  shape,
  color,
  createdAt,
});

describe("the agents' colors from their crew's logo", () => {
  test("a new agent takes a logo color no agent of its shape has, the least used first", () => {
    const coder = agent("bot_1", "square", BLUE);
    expect(logoColorFor(crew, "flower", [], null)).toBe(BLUE);
    expect(logoColorFor(crew, "flower", [coder], null)).toBe(ORANGE);
    expect(logoColorFor(crew, "square", [coder], null)).toBe(ORANGE);
    // Both on agents of its shape: the default palette's next.
    const coders = [coder, agent("bot_2", "square", ORANGE.toLowerCase())];
    expect(logoColorFor(crew, "square", coders, null)).toBeNull();
    // The chief is the star, whatever its work: its blue is free for a coder.
    expect(logoColorFor(crew, "square", coders, "bot_1")).toBe(BLUE);
    expect(logoColorFor({ logo: null }, "square", [], null)).toBeNull();
  });

  test("painting the crew keeps agents of one shape apart, oldest first", () => {
    const bots = [
      agent("bot_3", "flower", "#333333", 3),
      agent("bot_1", "square", "#111111", 1),
      agent("bot_2", "square", "#222222", 2),
    ];
    const painted = paintedColors({ leadBotId: null }, [BLUE, ORANGE], bots);
    expect(painted.get("bot_1")).toBe(BLUE);
    expect(painted.get("bot_2")).toBe(ORANGE);
    expect(painted.get("bot_3")).toBe(BLUE);
  });

  test("the fake daemon reads colors in a logo, paints with them and gives them to new agents", async () => {
    const fake = new FakeBotloft();
    const { id: crewId } = fake.addCrew("Shop");
    const ana = fake.addBot(crewId, "Ana");
    await expect(fake.call("crews.useLogoColors", { crewId })).rejects.toThrow("no colors");
    const saved = await fake.call("crews.setLogo", {
      crewId,
      image: { mediaType: "image/png", data: "iVBORw0KGgo" },
    });
    const palette = saved.logo?.palette ?? [];
    expect(palette.length).toBeGreaterThan(1);
    const painted = await fake.call("crews.useLogoColors", { crewId });
    expect(painted.map((bot) => [bot.id, bot.color])).toEqual([[ana.id, palette[0]]]);
    expect(await fake.call("crews.useLogoColors", { crewId })).toEqual([]);
    const leo = await fake.call("bots.create", {
      crewId,
      name: "Leo",
      role: "",
      instructions: "",
    });
    expect(palette.slice(1)).toContain(leo.color);
  });
});

import { describe, expect, it } from "vitest";
import { FakeBotloft } from "./fake";
import { BOT_SHAPES, leastUsedShape, NO_WEAR, shapeOf, wearOf } from "./mascot";
import type { Wear } from "./protocol.gen";

const BERET: Wear = { hat: "beret", glasses: "none", headphones: false };
const PHONES: Wear = { hat: "none", glasses: "round", headphones: true };

describe("what an agent's toy wears", () => {
  it("wears its own, else its crew's, else nothing", () => {
    const crew = { leadBotId: null, wear: PHONES };
    expect(wearOf({ id: "bot_a", wear: BERET }, crew)).toEqual(BERET);
    expect(wearOf({ id: "bot_a", wear: null }, crew)).toEqual(PHONES);
    expect(wearOf({ id: "bot_a", wear: null }, undefined)).toEqual(NO_WEAR);
  });

  it("puts the crown on the chief, over any other hat", () => {
    const crew = { leadBotId: "bot_chief", wear: PHONES };
    expect(wearOf({ id: "bot_chief", wear: null }, crew)).toEqual({ ...PHONES, hat: "crown" });
    expect(wearOf({ id: "bot_chief", wear: BERET }, crew).hat).toBe("crown");
    expect(wearOf({ id: "bot_other", wear: null }, crew).hat).toBe("none");
  });

  it("draws the chief as the star while it leads, else the shape its role gave it", () => {
    const writer = { id: "bot_writer", shape: "drop" as const };
    expect(shapeOf(writer, { leadBotId: null })).toBe("drop");
    expect(shapeOf(writer, { leadBotId: "bot_writer" })).toBe("star");
    expect(shapeOf(writer, { leadBotId: "bot_other" })).toBe("drop");
    expect(shapeOf(writer, undefined)).toBe("drop");
  });

  it("gives a crew a shape it does not use yet", () => {
    const taken = [...BOT_SHAPES.slice(0, 5)];
    for (let i = 0; i < 9; i++) {
      const shape = leastUsedShape(`bot_${i}`, taken);
      expect(taken).not.toContain(shape);
      expect(shape).not.toBe("star");
      taken.push(shape);
    }
  });
});

describe("the fake daemon's toys", () => {
  it("gives new agents shapes their crew does not use, and their crew's wear", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Bakery");
    const shapes = new Set<string>();
    for (const name of ["Orders", "Menu", "Stock"]) {
      const bot = await fake.call("bots.create", {
        crewId: crew.id,
        name,
        role: "",
        instructions: "",
      });
      expect(bot.wear).toBeNull();
      shapes.add(bot.shape);
    }
    expect(shapes.size).toBe(3);
  });

  it("dresses an agent and a crew, and keeps the crown for the chief", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Studio");
    const bot = await fake.call("bots.create", {
      crewId: crew.id,
      name: "Writer",
      role: "",
      instructions: "",
    });
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));

    const dressed = await fake.call("bots.setMascot", {
      botId: bot.id,
      shape: "cloud",
      wear: BERET,
    });
    expect([dressed.shape, dressed.wear]).toEqual(["cloud", BERET]);
    const studio = await fake.call("crews.setWear", { crewId: crew.id, wear: PHONES });
    expect(studio.wear).toEqual(PHONES);
    expect(seen).toEqual(["bot.changed", "crew.changed"]);

    const crown: Wear = { ...NO_WEAR, hat: "crown" };
    await expect(
      fake.call("bots.setMascot", { botId: bot.id, shape: "cloud", wear: crown }),
    ).rejects.toThrow(/chief/);
    await expect(fake.call("crews.setWear", { crewId: crew.id, wear: crown })).rejects.toThrow(
      /chief/,
    );
  });
});

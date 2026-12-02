import { describe, expect, it } from "vitest";
import { FakeBotloft } from "./fake";

describe("the fake's assistants (spec 46)", () => {
  it("makes an agent with no crew an assistant, alone in a hidden crew", async () => {
    const fake = new FakeBotloft();
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    const ana = await fake.call("bots.create", {
      name: "Ana",
      role: "Keeps my agenda",
      instructions: "",
    });
    const crew = fake.crew(ana.crewId);
    expect(crew).toMatchObject({ name: "Ana", system: "solo", leadBotId: null });
    expect(ana.workspace).toBe(`C:\\Users\\owner\\Botloft\\${crew.slug}`);
    // The app learns the crew before the agent.
    expect(seen.indexOf("crew.changed")).toBeLessThan(seen.indexOf("bot.changed"));

    const leo = await fake.call("catalog.add", {
      templateId: "personal-assistant",
      name: "Leo",
      role: "Helps me",
    });
    expect(fake.crew(leo.crewId).system).toBe("solo");
    expect(leo.color).not.toBe(ana.color);
  });

  it("keeps the crew to one agent, renames it with the agent and deletes it with it", async () => {
    const fake = new FakeBotloft();
    const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
    const crewId = ana.crewId;
    await expect(
      fake.call("bots.create", { crewId, name: "Leo", role: "", instructions: "" }),
    ).rejects.toThrow("assistant");
    await expect(fake.call("crews.setLead", { crewId, botId: ana.id })).rejects.toThrow(
      "assistant",
    );
    await expect(
      fake.call("bots.create", { name: "Leo", role: "", instructions: "", lead: true }),
    ).rejects.toThrow("assistant");

    await fake.call("bots.update", { botId: ana.id, name: "Bia" });
    expect(fake.crew(crewId).name).toBe("Bia");

    await fake.call("bots.delete", { botId: ana.id });
    expect(fake.crews.has(crewId)).toBe(false);
  });
});

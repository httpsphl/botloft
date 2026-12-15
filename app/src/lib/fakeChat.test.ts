import { describe, expect, test } from "vitest";
import { FakeBotloft } from "./fake";

describe("the fake's chat history, like the daemon's", () => {
  test("has nothing older than an item it does not know", async () => {
    const fake = new FakeBotloft();
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout");
    fake.chat.reply(bot.id, "Hello");
    expect(await fake.call("chat.history", { botId: bot.id, before: "cht_gone" })).toEqual([]);
  });

  test("takes 1 to 200 items a page", async () => {
    const fake = new FakeBotloft();
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout");
    await expect(fake.call("chat.history", { botId: bot.id, limit: 0 })).rejects.toThrow();
    await expect(fake.call("chat.history", { botId: bot.id, limit: 201 })).rejects.toThrow();
    expect(await fake.call("chat.history", { botId: bot.id, limit: 200 })).toEqual([]);
  });
});

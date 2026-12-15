import { describe, expect, it } from "vitest";
import { mainConversationOf } from "./conversations";
import { FakeBotloft } from "./fake";

describe("the fake's conversations", () => {
  it("opens, names, archives and brings back a conversation beside the main one", async () => {
    const fake = new FakeBotloft();
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout");

    const [main] = await fake.call("conversations.list", { botId: bot.id });
    expect(main?.id).toBe(mainConversationOf(bot.id));
    expect(main?.main).toBe(true);

    const made = await fake.call("conversations.create", { botId: bot.id });
    expect(made.state).toBe("sleeping");
    expect(seen).toContain("conversation.changed");
    const named = await fake.call("conversations.rename", {
      conversationId: made.id,
      title: " Trip plans ",
    });
    expect(named).toMatchObject({ title: "Trip plans", titleBy: "owner" });
    await expect(
      fake.call("conversations.rename", { conversationId: main?.id ?? "", title: "Mine" }),
    ).rejects.toThrow("main conversation");

    await fake.call("conversations.archive", { conversationId: made.id });
    expect(await fake.call("conversations.list", { botId: bot.id })).toHaveLength(1);
    expect(await fake.call("conversations.archived", { botId: bot.id })).toHaveLength(1);
    const back = await fake.call("conversations.unarchive", { conversationId: made.id });
    expect(back.archivedAt).toBeNull();
    expect(await fake.call("conversations.list", { botId: bot.id })).toHaveLength(2);
  });

  it("deletes only an archived conversation that is not the main one", async () => {
    const fake = new FakeBotloft();
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout");
    const made = await fake.call("conversations.create", { botId: bot.id });
    fake.chat.reply(bot.id, "In the main one");
    fake.chat.reply(bot.id, "In the other one", made.id);

    const main = { conversationId: mainConversationOf(bot.id) };
    await expect(fake.call("conversations.delete", main)).rejects.toThrow("main conversation");
    const open = { conversationId: made.id };
    await expect(fake.call("conversations.delete", open)).rejects.toThrow("archive");
    await fake.call("conversations.archive", open);
    const gone = await fake.call("conversations.delete", open);
    expect(gone).toEqual({ conversationId: made.id, botId: bot.id });
    expect(seen).toContain("conversation.deleted");
    expect(await fake.call("conversations.archived", { botId: bot.id })).toEqual([]);
    expect(fake.chat.items.map((item) => item.conversationId)).toEqual([main.conversationId]);
    await expect(fake.call("conversations.delete", open)).rejects.toThrow("not found");
  });

  it("keeps a message still on its way and sends it to the main one", async () => {
    const fake = new FakeBotloft();
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout");
    const made = await fake.call("conversations.create", { botId: bot.id });
    const send = (body: string) =>
      fake.call("messages.send", { botId: bot.id, body, conversationId: made.id });
    const read = await send("Read");
    const late = await send("Late");
    fake.conversation.read(fake.conversation.deliveryOf(read.id).id);
    const open = { conversationId: made.id };
    await fake.call("conversations.archive", open);
    // An answer that came after the archiving, not yet delivered.
    fake.conversation.deliveryOf(late.id).conversationId = made.id;

    await fake.call("conversations.delete", open);
    expect(fake.conversation.messages.map((message) => message.body)).toEqual(["Late"]);
    expect(fake.conversation.deliveryOf(late.id).conversationId).toBe(mainConversationOf(bot.id));
  });
});

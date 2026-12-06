import { expect, test } from "vitest";
import { seedNews } from "../../dev/seedNews";
import { seedTrackers } from "../../dev/seedTrackers";
import { FakeBotloft } from "../../lib/fake";

test("the preview's news: a running routine and eight items, one followed, one with a document", async () => {
  const fake = new FakeBotloft();
  const nina = await fake.call("bots.create", { name: "Nina", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: nina.id });
  seedTrackers(fake, nina.id);
  await seedNews(fake, nina.id);

  const feed = await fake.call("posts.feed", { botId: nina.id });
  expect(feed.routineId).not.toBeNull();
  expect(fake.routines.routines.get(feed.routineId ?? "")?.enabled).toBe(true);

  const items = await fake.call("posts.list", { botId: nina.id, limit: 100 });
  expect(items).toHaveLength(8);
  expect(items.filter((post) => post.readAt === null)).toHaveLength(3);
  expect(items.filter((post) => post.liked)).toHaveLength(1);
  expect(items.filter((post) => post.action)).toHaveLength(1);
  const tracked = items.find((post) => post.source === "tracker");
  expect(tracked?.trackerId).toBeTruthy();
  expect(fake.trackers.trackers.get(tracked?.trackerId ?? "")?.botId).toBe(nina.id);
  expect(new Set(items.map((post) => post.icon)).size).toBeGreaterThan(4);

  // The linked one is a document of the main assistant itself.
  const linked = items.filter((post) => post.cardId !== null);
  expect(linked).toHaveLength(1);
  const card = fake.chat.items.find((item) => item.id === linked[0]?.cardId);
  expect(card?.botId).toBe(nina.id);
  expect(card?.body.kind === "card" && card.body.document?.kind).toBe("research");
});

test("the news need the tracker their followed item points at", async () => {
  const fake = new FakeBotloft();
  const nina = await fake.call("bots.create", { name: "Nina", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: nina.id });
  await expect(seedNews(fake, nina.id)).rejects.toThrow(/tracker/);
});

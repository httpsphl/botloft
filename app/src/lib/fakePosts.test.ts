import { describe, expect, it } from "vitest";
import { FakeBotloft } from "./fake";
import type { Schedule } from "./protocol.gen";

const WEEKLY: Schedule = { kind: "weekly", days: [1], time: "08:00" };

async function setup() {
  const fake = new FakeBotloft();
  const main = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: main.id });
  return { fake, botId: main.id };
}

describe("the fake's news (spec 49.5)", () => {
  it("lists newest first, pages with before and hides dismissed items", async () => {
    const { fake, botId } = await setup();
    const ids = [1, 2, 3, 4].map((n) => fake.posts.add({ botId, title: `n${n}`, text: "t" }).id);
    await fake.call("posts.act", { postId: ids[1] as string, action: "dismiss" });
    const first = await fake.call("posts.list", { botId, limit: 2 });
    expect(first.map((post) => post.title)).toEqual(["n4", "n3"]);
    const next = await fake.call("posts.list", { botId, before: first[1]?.id as string });
    expect(next.map((post) => post.title)).toEqual(["n1"]);
    expect(await fake.call("posts.list", { botId, before: "pst_nope" })).toEqual([]);
  });

  it("likes, unlikes and dismisses, with a conflict on a dismissed item", async () => {
    const { fake, botId } = await setup();
    const post = fake.posts.add({ botId, title: "a", text: "b" });
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    expect((await fake.call("posts.act", { postId: post.id, action: "like" })).liked).toBe(true);
    await fake.call("posts.act", { postId: post.id, action: "like" });
    expect(seen).toEqual(["post.changed"]);
    expect((await fake.call("posts.act", { postId: post.id, action: "unlike" })).liked).toBe(false);
    const gone = await fake.call("posts.act", { postId: post.id, action: "dismiss" });
    expect(gone.dismissedAt).not.toBeNull();
    expect(gone.readAt).not.toBeNull();
    await fake.call("posts.act", { postId: post.id, action: "dismiss" });
    await expect(fake.call("posts.act", { postId: post.id, action: "like" })).rejects.toThrow(
      "dismissed",
    );
  });

  it("marks the unread ones as read and says how many", async () => {
    const { fake, botId } = await setup();
    fake.posts.add({ botId, title: "a", text: "b" });
    fake.posts.add({ botId, title: "c", text: "d", read: true });
    expect(await fake.call("posts.read", { botId })).toEqual({ read: 1 });
    expect(await fake.call("posts.read", { botId })).toEqual({ read: 0 });
  });

  it("starts the feed as a routine of the main assistant, once", async () => {
    const { fake, botId } = await setup();
    const asked = { botId, name: "News", prompt: "Find news", schedule: WEEKLY, timezone: "UTC" };
    expect(await fake.call("posts.feed", { botId })).toEqual({ botId, routineId: null });
    const feed = await fake.call("posts.startFeed", asked);
    expect(feed.routineId).not.toBeNull();
    expect(fake.routines.routines.get(feed.routineId as string)?.enabled).toBe(true);
    await expect(fake.call("posts.startFeed", asked)).rejects.toThrow("already has a news");
    await expect(
      fake.call("posts.startFeed", { ...asked, schedule: { kind: "manual" } }),
    ).rejects.toThrow("schedule");
    // Once its routine is archived the feed is gone and can start again.
    await fake.call("routines.archive", { routineId: feed.routineId as string });
    expect(await fake.call("posts.feed", { botId })).toEqual({ botId, routineId: null });
    expect((await fake.call("posts.startFeed", asked)).routineId).not.toBe(feed.routineId);

    const other = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
    await expect(fake.call("posts.startFeed", { ...asked, botId: other.id })).rejects.toThrow(
      "main assistant",
    );
  });

  it("leaves an item from a tracker report, in place while unread", async () => {
    const { fake, botId } = await setup();
    const tracker = fake.trackers.add({
      botId,
      title: "Flight price",
      kind: "watch",
      check: "look",
      schedule: WEEKLY,
    });
    fake.trackers.report(tracker.id, { status: "R$ 900", note: "down" });
    fake.trackers.report(tracker.id, { status: "R$ 850" });
    const list = await fake.call("posts.list", { botId });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      source: "tracker",
      trackerId: tracker.id,
      icon: "eye",
      title: "Flight price",
      text: "R$ 850",
    });
    // Read, it stays: the next change is a new item.
    await fake.call("posts.read", { botId });
    fake.trackers.report(tracker.id, { status: "R$ 800" });
    expect(await fake.call("posts.list", { botId })).toHaveLength(2);
    // Needing attention goes to the owner, not to the news.
    fake.trackers.report(tracker.id, { status: "sold out", attention: true });
    expect(await fake.call("posts.list", { botId })).toHaveLength(2);
  });

  it("pages on from a dismissed item", async () => {
    const { fake, botId } = await setup();
    const ids = [1, 2, 3].map((n) => fake.posts.add({ botId, title: `n${n}`, text: "t" }).id);
    await fake.call("posts.act", { postId: ids[2] as string, action: "dismiss" });
    const next = await fake.call("posts.list", { botId, before: ids[2] as string });
    expect(next.map((post) => post.title)).toEqual(["n2", "n1"]);
  });

  it("leaves no item when a report does not move the status", async () => {
    const { fake, botId } = await setup();
    const tracker = fake.trackers.add({
      botId,
      title: "Price",
      kind: "watch",
      check: "look",
      schedule: WEEKLY,
    });
    fake.trackers.report(tracker.id, { status: "A" });
    await fake.call("posts.read", { botId });
    fake.trackers.report(tracker.id, { status: "A", note: "same" });
    expect(await fake.call("posts.list", { botId })).toHaveLength(1);
  });

  it("switches the feed off, not archived, when another becomes main or it leaves", async () => {
    const { fake, botId } = await setup();
    const asked = { botId, name: "News", prompt: "Find news", schedule: WEEKLY, timezone: "UTC" };
    const feed = await fake.call("posts.startFeed", asked);
    const routine = fake.routines.routines.get(feed.routineId as string);
    const other = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    await fake.call("assistants.setMain", { botId: other.id });
    expect(routine).toMatchObject({ enabled: false, nextRunAt: null, archivedAt: null });
    expect(seen).toContain("routine.changed");
    expect((await fake.call("posts.feed", { botId })).routineId).toBe(feed.routineId);

    // Archived, the routine stays off if the agent comes back.
    await fake.call("assistants.setMain", { botId });
    await fake.call("routines.setEnabled", { routineId: feed.routineId as string, enabled: true });
    await fake.call("bots.archive", { botId });
    expect(fake.mainAssistantId).toBeNull();
    expect(routine?.enabled).toBe(false);
    // Archived, it still answers, with no feed to show.
    expect(await fake.call("posts.feed", { botId })).toEqual({ botId, routineId: null });
    expect(await fake.call("posts.list", { botId })).toEqual([]);
    expect(await fake.call("posts.read", { botId })).toEqual({ read: 0 });
    await fake.call("bots.unarchive", { botId });
    expect(routine?.enabled).toBe(false);
    expect((await fake.call("posts.feed", { botId })).routineId).toBe(feed.routineId);
  });

  it("tells the main assistant first, then the feed, and orders by time", async () => {
    const { fake, botId } = await setup();
    const asked = { botId, name: "News", prompt: "Find news", schedule: WEEKLY, timezone: "UTC" };
    await fake.call("posts.startFeed", asked);
    const seen: string[] = [];
    fake.subscribe((event) => seen.push(event.name));
    await fake.call("assistants.setMain", { botId: null });
    expect(seen).toEqual(["assistants.mainChanged", "routine.changed"]);

    // An item written later with an older time lists below, as in the daemon.
    fake.posts.add({ botId, title: "new", text: "t", at: fake.now });
    fake.posts.add({ botId, title: "old", text: "t", at: fake.now - 1_000 });
    const listed = await fake.call("posts.list", { botId });
    expect(listed.map((post) => post.title)).toEqual(["new", "old"]);
    const older = await fake.call("posts.list", { botId, before: listed[0]?.id as string });
    expect(older.map((post) => post.title)).toEqual(["old"]);
  });

  it("drops the items and the feed of a deleted agent", async () => {
    const { fake, botId } = await setup();
    fake.posts.add({ botId, title: "a", text: "b" });
    fake.posts.seedFeed(botId, "rtn_x");
    await fake.call("bots.delete", { botId, recycleFolder: false });
    expect(fake.posts.posts).toHaveLength(0);
    expect(fake.posts.feeds.size).toBe(0);
  });
});

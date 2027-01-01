// Marking replies as read from the home (spec 15.1), without opening the
// chats: all at once or one by one, and what it leaves alone.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { RoutineRun } from "../../lib/protocol.gen";
import { renderApp, sidebar } from "../../test/app";

beforeEach(() => {
  localStorage.clear();
  // Replies from the start of time count; the app would skip older ones.
  localStorage.setItem("botloft.seenSince", "1");
});
afterEach(cleanup);

function setup() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const scout = fake.addBot(crew.id, "Scout");
  const writer = fake.addBot(crew.id, "Writer");
  for (const bot of [scout, writer]) {
    fake.setBotState(bot.id, "idle");
    fake.chat.reply(bot.id, `${bot.name} is done.`);
  }
  return { fake, scout, writer };
}

const replies = () => screen.findByRole("region", { name: "New replies" });
const row = (name: string) =>
  within(sidebar()).getByRole("button", { name: new RegExp(`^${name},`) });

test("all of them at once, and the part goes", async () => {
  const { fake, scout, writer } = setup();
  renderApp(fake);
  const part = await replies();
  expect(row("Scout").getAttribute("aria-label")).toBe("Scout, Idle, unread");
  fireEvent.click(within(part).getByRole("button", { name: "Mark all as read" }));
  expect(screen.queryByRole("region", { name: "New replies" })).toBeNull();
  expect(row("Scout").getAttribute("aria-label")).toBe("Scout, Idle");
  expect(row("Writer").getAttribute("aria-label")).toBe("Writer, Idle");
  // The daemon keeps it too, and the phone.
  const read = fake.calls.filter((call) => call.method === "chat.read");
  expect(read.map((call) => call.params)).toEqual(
    expect.arrayContaining([{ botId: scout.id }, { botId: writer.id }]),
  );
});

test("one of them, without opening its chat", async () => {
  const { fake } = setup();
  renderApp(fake);
  const part = await replies();
  fireEvent.click(within(part).getByRole("button", { name: "Mark Scout's reply as read" }));
  expect(row("Scout").getAttribute("aria-label")).toBe("Scout, Idle");
  expect(row("Writer").getAttribute("aria-label")).toBe("Writer, Idle, unread");
  expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeTruthy();
});

test("a reply in another conversation of the agent is read too", async () => {
  const { fake, scout } = setup();
  const trip = fake.conversations.handlers()["conversations.create"]({ botId: scout.id });
  fake.chat.reply(scout.id, "Three flights.", trip.id);
  renderApp(fake);
  const part = await replies();
  fireEvent.click(within(part).getByRole("button", { name: "Mark all as read" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "New replies" })).toBeNull());
  expect(fake.calls).toContainEqual(
    expect.objectContaining({
      method: "chat.read",
      params: { botId: scout.id, conversationId: trip.id },
    }),
  );
});

test("a routine that failed still waits for the owner, until they open the chat", async () => {
  const { fake, scout } = setup();
  const routine = fake.routines.handlers()["routines.create"]({
    botId: scout.id,
    name: "Morning summary",
    prompt: "Summarize",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
    timezone: "UTC",
  });
  const run: RoutineRun = {
    id: fake.id("rrn"),
    routineId: routine.id,
    scheduledFor: fake.now,
    status: "failed",
    reason: null,
    skippedCount: 0,
    nothingNew: false,
    waited: null,
    askedBy: "schedule",
    cloud: false,
    messageId: null,
    createdAt: fake.now,
    finishedAt: fake.now,
    signal: null,
  };
  routine.lastRun = run;
  renderApp(fake);
  const failed = "Scout's routine “Morning summary” failed";
  expect(await screen.findByText(failed)).toBeTruthy();
  fireEvent.click(within(await replies()).getByRole("button", { name: "Mark all as read" }));
  // The daemon's own mark comes back with the agent.
  act(() => {
    scout.readThrough = Date.now() + 1000;
    fake.setBotState(scout.id, "idle");
  });
  const line = screen.getByText(failed).closest("li") as HTMLElement;
  fireEvent.click(within(line).getByRole("button", { name: "Open" }));
  await screen.findByRole("heading", { level: 1, name: "Scout" });
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  await screen.findByRole("heading", { level: 1, name: "Home" });
  expect(screen.queryByText(failed)).toBeNull();
});

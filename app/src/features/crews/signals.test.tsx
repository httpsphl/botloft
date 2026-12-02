import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

beforeEach(() => {
  // Replies from the start of time count; the app would skip older ones.
  localStorage.setItem("botloft.seenSince", "1");
  localStorage.removeItem("botloft.seen");
});
afterEach(() => {
  cleanup();
  resetPrefs();
  localStorage.removeItem("botloft.seenSince");
  localStorage.removeItem("botloft.seen");
});

const row = (name: string) =>
  within(sidebar()).getByRole("button", { name: new RegExp(`^${name},`) });

describe("the signals of the list", () => {
  test("a row shows its strongest signal: waiting for the owner, then unread", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    const scout = fake.addBot(crew.id, "Scout");
    const writer = fake.addBot(crew.id, "Writer");
    fake.setBotState(scout.id, "idle");
    fake.setBotState(writer.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Writer");
    await screen.findByRole("list", { name: "Messages" });
    act(() => {
      fake.chat.reply(scout.id, "Found three sources.");
    });
    expect(row("Scout").querySelectorAll(".bg-accent")).toHaveLength(1);

    // Now it waits for an answer: its badge says so, without the dot.
    act(() => {
      fake.setBotState(scout.id, "needs_approval");
    });
    expect(row("Scout").getAttribute("aria-label")).toContain("unread");
    expect(row("Scout").querySelectorAll(".bg-accent")).toHaveLength(0);
  });

  test("the filters fit on one line, each named for the screen reader", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    const filters = screen.getByRole("group", { name: "Filter conversations" });
    expect(filters.className).toContain("flex-nowrap");
    expect(within(filters).getByRole("button", { name: /^Needs you/ }).title).toBe("Needs you");
  });
});

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(() => {
  cleanup();
  resetPrefs();
});
beforeEach(() => localStorage.clear());

/** Scout with its main conversation and "Trip plans", open on its chat. */
async function scoutOpen() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  fake.chat.reply(scout.id, "Hello from the main one");
  const trip = fake.conversations.add(scout.id, "Trip plans");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByText("Hello from the main one");
  return { fake, scout, trip };
}

const picker = () => screen.getByRole("button", { name: "Conversations with Scout" });

describe("the conversation picker in the header", () => {
  test("switches to another conversation, with the list on the left hidden too", async () => {
    await scoutOpen();
    fireEvent.click(screen.getByRole("button", { name: "Hide the agents list" }));
    fireEvent.click(picker());
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((item) => item.textContent),
    ).toEqual(["Main", "Trip plans"]);
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Trip plans" }));
    expect(await screen.findByRole("button", { name: "Conversations with Scout" })).toBeDefined();
    await waitFor(() => expect(picker().textContent).toContain("Trip plans"));
  });

  test("brings back an archived conversation", async () => {
    const { fake, trip } = await scoutOpen();
    act(() => {
      fake.conversations.handlers()["conversations.archive"]({ conversationId: trip.id });
    });
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole("menuitem", { name: "Archived conversations" }));
    const dialog = screen.getByRole("dialog", { name: "Archived conversations with Scout" });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Restore" }));
    await within(dialog).findByText("No conversation is archived.");
    expect(fake.calls.some((call) => call.method === "conversations.unarchive")).toBe(true);
  });
});

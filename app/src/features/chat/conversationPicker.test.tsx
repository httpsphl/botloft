import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcError } from "../../lib/rpc";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(() => {
  cleanup();
  resetPrefs();
  vi.restoreAllMocks();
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

  /** Archives "Trip plans" and opens the archived list. */
  async function archivedList() {
    const opened = await scoutOpen();
    act(() => {
      opened.fake.conversations.handlers()["conversations.archive"]({
        conversationId: opened.trip.id,
      });
    });
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole("menuitem", { name: "Archived conversations" }));
    const dialog = screen.getByRole("dialog", { name: "Archived conversations with Scout" });
    await within(dialog).findByText("Trip plans");
    return { ...opened, dialog };
  }

  /** The same, with the question to delete "Trip plans" open. */
  async function archivedTrip() {
    const opened = await archivedList();
    fireEvent.click(within(opened.dialog).getByRole("button", { name: "Delete Trip plans" }));
    const confirm = screen.getByRole("dialog", { name: "Delete Trip plans for good?" });
    return { ...opened, confirm };
  }

  test("deletes an archived conversation after confirming", async () => {
    const { fake, dialog, confirm } = await archivedTrip();
    expect(confirm.textContent).toContain("Everything said in it goes");
    expect(confirm.textContent).toContain("The files you sent in it stay in Scout's folder");
    expect(confirm.textContent).toContain("This can't be undone.");
    // The row leaves by itself, not only when the notice comes back.
    const emit = fake.emit.bind(fake);
    vi.spyOn(fake, "emit").mockImplementation((event) => {
      if (event.name !== "conversation.deleted") emit(event);
    });
    // Cancel keeps it.
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(within(dialog).getByText("Trip plans")).toBeDefined();
    expect(fake.calls.some((call) => call.method === "conversations.delete")).toBe(false);

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Trip plans" }));
    const again = screen.getByRole("dialog", { name: "Delete Trip plans for good?" });
    fireEvent.click(within(again).getByRole("button", { name: "Delete conversation" }));
    await within(dialog).findByText("No conversation is archived.");
    expect(fake.calls.some((call) => call.method === "conversations.delete")).toBe(true);
    expect(await screen.findByText("Conversation deleted")).toBeDefined();
  });

  test("a conversation deleted in another window leaves the list", async () => {
    const { fake, trip, dialog } = await archivedList();
    act(() => {
      fake.conversations.handlers()["conversations.delete"]({ conversationId: trip.id });
    });
    await within(dialog).findByText("No conversation is archived.");
  });

  test("a failed delete keeps the confirmation open with the error under Details", async () => {
    const { fake, dialog, confirm } = await archivedTrip();
    fake.failNext("conversations.delete", new RpcError(-32003, "still stopping"));
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete conversation" }));
    expect(await within(confirm).findByText("That did not work")).toBeDefined();
    expect(within(confirm).getByText("Details")).toBeDefined();
    expect(within(dialog).getByText("Trip plans")).toBeDefined();
  });
});

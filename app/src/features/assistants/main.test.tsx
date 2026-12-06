import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { Bot } from "../../lib/protocol.gen";
import { prefs } from "../../shell/prefs";
import { rail, renderApp, sidebar } from "../../test/app";

afterEach(() => {
  cleanup();
  prefs.mainInviteHidden.reset();
});

/** A crew with its agent, and the assistant Ana. */
async function withAna() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Site");
  const worker = fake.addBot(crew.id, "Scout");
  const ana = await fake.call("bots.create", { name: "Ana", role: "Helps me", instructions: "" });
  return { fake, ana, worker };
}

const setMain = (fake: FakeBotloft, bot: Bot) => fake.call("assistants.setMain", { botId: bot.id });

/** The list, once the app has opened. */
const list = () => screen.findByRole("navigation", { name: "Crews" });
const invite = () => screen.findByRole("region", { name: "Choose your main assistant" });
const mainPart = () => screen.findByRole("region", { name: "Your main assistant" });

describe("the main assistant (spec 49.1)", () => {
  test("an assistant becomes the main one from its menu, first in the list and on the home", async () => {
    const { fake, ana } = await withAna();
    renderApp(fake);
    fireEvent.click(await within(await list()).findByRole("button", { name: /^Ana/ }));
    await screen.findByRole("heading", { level: 1, name: "Ana" });
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Make it my main assistant" }));
    await waitFor(() => expect(fake.mainAssistantId).toBe(ana.id));

    // One line for it, above the assistants' section.
    await waitFor(() => {
      const rows = within(sidebar()).getAllByRole("button", { name: /^Ana/ });
      expect(rows).toHaveLength(1);
      const row = rows[0] as HTMLElement;
      const section = within(sidebar()).getByRole("button", { name: /^Assistants/ });
      expect(row.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(row).getByText("Main")).toBeTruthy();
    });

    // The menu takes it back.
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    expect(screen.getByRole("menuitem", { name: "No longer my main assistant" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    // On the home it comes first, one click from its chat.
    fireEvent.click(within(rail()).getByRole("button", { name: "Home" }));
    const part = await mainPart();
    expect(screen.queryByRole("region", { name: "Choose your main assistant" })).toBeNull();
    fireEvent.click(within(part).getByRole("button", { name: "Open the chat with Ana" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ana" })).toBeTruthy();
  });

  test("the home invites the owner to choose one among their assistants", async () => {
    const { fake, ana } = await withAna();
    renderApp(fake);
    const card = await invite();
    // Only assistants are offered: an agent of a crew cannot be it.
    expect(within(card).queryByRole("button", { name: /Scout/ })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Make Ana my main assistant" }));
    await mainPart();
    expect(fake.mainAssistantId).toBe(ana.id);
    expect(screen.queryByRole("region", { name: "Choose your main assistant" })).toBeNull();
  });

  test("the invitation stays away once the owner says not now", async () => {
    const { fake } = await withAna();
    renderApp(fake);
    fireEvent.click(within(await invite()).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("region", { name: "Choose your main assistant" })).toBeNull();
    expect(prefs.mainInviteHidden.get()).toBe(true);
    // The assistants' page still offers it.
    fireEvent.click(within(sidebar()).getByRole("button", { name: /^Assistants/ }));
    const page = await screen.findByRole("region", { name: "Assistants" });
    expect(within(page).getByRole("button", { name: "Make Ana my main assistant" })).toBeTruthy();
  });

  test("an assistant created from the invitation is the main one", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    renderApp(fake);
    fireEvent.click(within(await invite()).getByRole("button", { name: "Create my assistant" }));
    const dialog = await screen.findByRole("dialog", { name: "New assistant" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Bia" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create agent" }));

    await screen.findByRole("heading", { level: 1, name: "Bia" });
    const bia = [...fake.bots.values()].find((bot) => bot.name === "Bia");
    expect(fake.mainAssistantId).toBe(bia?.id);
    // Its chat says so beside its state.
    const header = screen.getByRole("heading", { level: 1, name: "Bia" }).closest("header");
    expect(within(header as HTMLElement).getByTitle(/^Your main assistant/)).toBeTruthy();
  });

  test("archived, it is the main one no more, and an agent of a crew never is", async () => {
    const { fake, ana, worker } = await withAna();
    await setMain(fake, ana);
    await expect(setMain(fake, worker)).rejects.toThrow(/only an assistant/);
    renderApp(fake);
    await mainPart();

    await act(async () => {
      await fake.call("bots.archive", { botId: ana.id });
    });
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Your main assistant" })).toBeNull(),
    );
    expect(fake.mainAssistantId).toBeNull();
  });
});

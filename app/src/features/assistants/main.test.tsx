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
  test("only the main assistant may wear Botloft's spark, a toy with no shape to pick", async () => {
    const { fake, ana } = await withAna();
    const leo = await fake.call("bots.create", { name: "Leo", role: "Helps", instructions: "" });
    await setMain(fake, leo);
    renderApp(fake);
    const edit = async (name: string) => {
      fireEvent.click(
        await within(await list()).findByRole("button", { name: new RegExp(`^${name}`) }),
      );
      await screen.findByRole("heading", { level: 1, name });
      fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
      return screen.getByRole("dialog", { name: `Edit ${name}` });
    };
    const other = await edit("Ana");
    expect(within(other).queryByRole("button", { name: "Botloft's spark" })).toBeNull();
    fireEvent.click(within(other).getByRole("button", { name: "Cancel" }));

    const dialog = await edit("Leo");
    expect(within(dialog).getByRole("group", { name: "Shape" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Botloft's spark" }));
    expect(within(dialog).queryByRole("group", { name: "Shape" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bots.get(leo.id)?.color).toBe("#FFFFFF"));
    expect(fake.bots.get(ana.id)?.color).not.toBe("#FFFFFF");
  });

  test("the main assistant is the first line of the assistants' section", async () => {
    const { fake } = await withAna();
    const leo = await fake.call("bots.create", { name: "Leo", role: "Helps", instructions: "" });
    await setMain(fake, leo);
    renderApp(fake);
    const rows = await within(await list()).findAllByRole("button", { name: /^(Ana|Leo)/ });
    expect(rows.map((row) => row.textContent?.match(/^(Ana|Leo)/)?.[1])).toEqual(["Leo", "Ana"]);
  });

  test("an assistant becomes the main one from its menu, first in the list and on the home", async () => {
    const { fake, ana } = await withAna();
    renderApp(fake);
    fireEvent.click(await within(await list()).findByRole("button", { name: /^Ana/ }));
    await screen.findByRole("heading", { level: 1, name: "Ana" });
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Make it my main assistant" }));
    await waitFor(() => expect(fake.mainAssistantId).toBe(ana.id));

    // One line for it, the first of the assistants' section.
    await waitFor(() => {
      const rows = within(sidebar()).getAllByRole("button", { name: /^Ana/ });
      expect(rows).toHaveLength(1);
      const row = rows[0] as HTMLElement;
      const section = within(sidebar()).getByRole("button", { name: /^Assistants/ });
      expect(row.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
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

  test("leaving the role, or taking it from another, asks first and says what stops", async () => {
    const { fake } = await withAna();
    const leo = await fake.call("bots.create", { name: "Leo", role: "Helps", instructions: "" });
    await setMain(fake, leo);
    renderApp(fake);
    const menu = async (name: string, item: string) => {
      fireEvent.click(
        await within(await list()).findByRole("button", { name: new RegExp(`^${name}`) }),
      );
      await screen.findByRole("heading", { level: 1, name });
      fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: item }));
    };

    // Taking it from Leo names Leo, and nothing changes until it is confirmed.
    await menu("Ana", "Make it my main assistant");
    const swap = await screen.findByRole("dialog", { name: "Change your main assistant?" });
    expect(within(swap).getByText(/Leo stops being the main assistant/)).toBeTruthy();
    expect(fake.mainAssistantId).toBe(leo.id);
    fireEvent.click(within(swap).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.mainAssistantId).toBe(leo.id);

    // Leaving the role asks too, and only confirming calls setMain with null.
    await menu("Leo", "No longer my main assistant");
    const leave = await screen.findByRole("dialog", {
      name: "Stop Leo being your main assistant?",
    });
    expect(within(leave).getByText(/Its news stops and does not start again/)).toBeTruthy();
    expect(fake.mainAssistantId).toBe(leo.id);
    fireEvent.click(within(leave).getByRole("button", { name: "Yes, change it" }));
    await waitFor(() => expect(fake.mainAssistantId).toBeNull());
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

  test("with nothing else yet, the app opens on the main assistant", async () => {
    // As Botloft makes it at its first start: no crew, no other assistant.
    const fake = new FakeBotloft();
    const juno = await fake.call("bots.create", { name: "Juno", role: "", instructions: "" });
    await setMain(fake, juno);
    renderApp(fake);
    await screen.findByRole("heading", { level: 1, name: "Juno" });
    expect(screen.getByText("What would you like to call me?")).toBeTruthy();
  });

  test("with a crew, it opens on the home as always", async () => {
    const { fake, ana } = await withAna();
    await setMain(fake, ana);
    renderApp(fake);
    await mainPart();
    expect(screen.queryByRole("heading", { level: 1, name: "Ana" })).toBeNull();
  });

  test("an assistant created from the invitation is the main one", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    renderApp(fake);
    // One click, no form: it gets its name in its own chat (spec 49.2).
    fireEvent.click(within(await invite()).getByRole("button", { name: "Create my assistant" }));

    await screen.findByRole("heading", { level: 1, name: "Juno" });
    const juno = [...fake.bots.values()].find((bot) => bot.name === "Juno");
    expect(fake.mainAssistantId).toBe(juno?.id);
    // On Opus at medium, as the one Botloft makes.
    expect(juno?.agent).toBe("claude");
    expect(juno?.model).toBe("opus");
    expect(juno?.effort).toBe("medium");
    // Its chat says so beside its state.
    const header = screen.getByRole("heading", { level: 1, name: "Juno" }).closest("header");
    expect(within(header as HTMLElement).getByTitle(/^Your main assistant/)).toBeTruthy();
  });

  test("it is made where the owner's new agents run", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    fake.system = { ...fake.system, enabledAgents: ["claude", "codex"] };
    fake.settings = { ...fake.settings, defaultAgent: "codex" };
    renderApp(fake);
    fireEvent.click(within(await invite()).getByRole("button", { name: "Create my assistant" }));
    await screen.findByRole("heading", { level: 1, name: "Juno" });
    const juno = [...fake.bots.values()].find((bot) => bot.name === "Juno");
    expect(fake.mainAssistantId).toBe(juno?.id);
    // Codex picks its own model and effort.
    expect(juno).toMatchObject({ agent: "codex", model: "default", effort: "default" });
  });

  test("the home says what waits in the news and what it follows", async () => {
    const { fake, ana } = await withAna();
    await setMain(fake, ana);
    const tracker = fake.trackers.add({
      botId: ana.id,
      title: "Flight price",
      kind: "watch",
      check: "look",
      schedule: { kind: "interval", minutes: 60 },
      attention: true,
    });
    fake.trackers.report(tracker.id, { status: "R$ 900", attention: true });
    fake.posts.add({ botId: ana.id, title: "Rain tomorrow", text: "Take an umbrella." });
    renderApp(fake);
    const part = await mainPart();
    await waitFor(() =>
      expect(
        within(part).getByText("1 news item to read · 1 thing it follows needs your attention"),
      ).toBeTruthy(),
    );
  });

  test("with no assistant at all, the page still offers to create the main one", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    prefs.mainInviteHidden.set(true);
    renderApp(fake);
    await list();
    fireEvent.click(within(sidebar()).getByRole("button", { name: /^Assistants/ }));
    const page = await screen.findByRole("region", { name: "Assistants" });
    expect(within(page).getByRole("button", { name: "Create my assistant" })).toBeTruthy();
  });

  test("a double click on Create makes one assistant", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    renderApp(fake);
    const button = within(await invite()).getByRole("button", { name: "Create my assistant" });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole("heading", { level: 1, name: "Juno" });
    expect([...fake.bots.values()].filter((bot) => bot.name === "Juno")).toHaveLength(1);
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

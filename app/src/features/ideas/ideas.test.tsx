import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import { es } from "../../i18n/es";
import { ptBR } from "../../i18n/pt-BR";
import { FakeBotloft } from "../../lib/fake";
import { renderApp } from "../../test/app";
import { GROUPS, IDEAS, STARTERS } from "./ideas";

afterEach(cleanup);

/** A crew with Scout, the main assistant Ana and the assistant Leo. */
async function withMain() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Site");
  fake.addBot(crew.id, "Scout");
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  renderApp(fake);
  return fake;
}

async function open(name: string) {
  const list = await screen.findByRole("navigation", { name: "Crews" });
  fireEvent.click(await within(list).findByRole("button", { name: new RegExp(`^${name}`) }));
  await screen.findByRole("heading", { level: 1, name });
}

describe("the ideas (spec 49.3)", () => {
  test("the main assistant has them in a tab, and one goes to the chat as a message", async () => {
    const fake = await withMain();
    await open("Ana");
    fireEvent.click(screen.getByRole("tab", { name: "Ideas" }));
    expect(
      screen.getAllByRole("region").flatMap((part) => part.getAttribute("aria-label") ?? []),
    ).toEqual(expect.arrayContaining(GROUPS.map((group) => en.ideas.groups[group])));

    const group = screen.getByRole("region", { name: "My computer" });
    fireEvent.click(within(group).getByRole("button", { name: /^Tidy a folder/ }));
    const dialog = await screen.findByRole("dialog", { name: "Tidy a folder" });
    // How it goes and what it uses, before anything is sent.
    expect(
      within(dialog).getByText(/It asks you the details in the chat, then does it/),
    ).toBeTruthy();
    expect(within(dialog).getByText(/Uses: the folders you point it to/)).toBeTruthy();
    expect(fake.conversation.messages).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Let's go" }));
    await waitFor(() =>
      expect(fake.conversation.messages.at(-1)?.body).toBe(
        "I want to tidy a folder on this computer. Show me the plan before you move anything. Before you start, ask me what you need to know.",
      ),
    );
    expect(fake.conversation.messages.at(-1)?.fromKind).toBe("owner");
    // The chat is where it goes on.
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("another assistant has no tab, and its empty chat offers four to start", async () => {
    const fake = await withMain();
    await open("Leo");
    expect(screen.queryByRole("tab", { name: "Ideas" })).toBeNull();
    const starters = screen.getByRole("region", { name: "Some ideas to start" });
    expect(
      within(starters)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(STARTERS.map((id) => en.ideas.items[id].title));

    // Cancelled, nothing is sent.
    fireEvent.click(within(starters).getByRole("button", { name: "Watch a price" }));
    const dialog = await screen.findByRole("dialog", { name: "Watch a price" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(fake.conversation.messages).toHaveLength(0);

    // An agent of a crew keeps its plain empty chat.
    await open("Scout");
    expect(screen.queryByRole("region", { name: "Some ideas to start" })).toBeNull();
  });

  test("the catalog is whole and its words fit, in every language", () => {
    for (const group of GROUPS) {
      expect(IDEAS.filter((idea) => idea.group === group).length).toBeGreaterThanOrEqual(4);
    }
    expect(new Set(STARTERS).size).toBe(4);
    for (const words of [en.ideas, ptBR.ideas, es.ideas]) {
      for (const idea of IDEAS) {
        const { title, how, start } = words.items[idea.id];
        // A title fits a button; the rest, two lines of a card.
        expect(title.length, title).toBeLessThanOrEqual(40);
        expect(how.length, how).toBeLessThanOrEqual(100);
        expect(start.length, start).toBeLessThanOrEqual(140);
        // The words are the owner's: no tool name in them.
        expect(`${title} ${how} ${start}`).not.toMatch(/ask_owner|schedule_routine|Claude/);
        for (const text of [title, how, start]) {
          expect(text).toBe(text.trim());
        }
      }
    }
  });
});

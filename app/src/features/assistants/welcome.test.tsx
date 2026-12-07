import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { prefs } from "../../shell/prefs";
import { renderApp } from "../../test/app";
import { offeredNames } from "./WelcomeBody";
import { firstName } from "./WelcomeCard";

afterEach(() => {
  cleanup();
  prefs.mainInviteHidden.reset();
});

const invite = () => screen.findByRole("region", { name: "Choose your main assistant" });
const main = (fake: FakeBotloft) => fake.bots.get(fake.mainAssistantId ?? "");

/** The app with a crew, then "Create my assistant" on the home. */
async function created() {
  const fake = new FakeBotloft();
  fake.addCrew("Site");
  renderApp(fake);
  fireEvent.click(within(await invite()).getByRole("button", { name: "Create my assistant" }));
  await screen.findByText("What would you like to call me?");
  return fake;
}

describe("the main assistant's welcome (spec 49.2)", () => {
  test("one click makes the assistant, and its chat opens on the welcome", async () => {
    const fake = await created();
    const bot = main(fake);
    // No form: it starts with the first suggested name and the app's own role.
    expect(bot?.name).toBe("Juno");
    expect(bot?.role).toBe("Helps me with my day");
    expect(screen.getByRole("heading", { level: 1, name: "Juno" })).toBeTruthy();
    expect(screen.getByText("I am your main assistant here in Botloft.")).toBeTruthy();
    // The name it has, then two others.
    const names = screen.getByRole("group", { name: "What would you like to call me?" });
    expect(
      within(names)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Juno", "Milo", "Skye", "Use this name"]);
  });

  test("the welcome carries the idea pills and says what the page has, until it closes", async () => {
    await created();
    expect(screen.getByRole("region", { name: "Some ideas to start" })).toBeTruthy();
    expect(screen.getByText(/On the tabs above: Ideas of what to ask me/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Milo" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Some ideas to start" })).toBeNull(),
    );
  });

  test("a suggested name renames it and asks it for its first words", async () => {
    const fake = await created();
    fireEvent.click(screen.getByRole("button", { name: "Milo" }));
    await screen.findByRole("heading", { level: 1, name: "Milo" });
    expect(main(fake)?.name).toBe("Milo");
    // The choice closes; what Botloft asked the assistant is one quiet line.
    await waitFor(() => expect(screen.queryByText("What would you like to call me?")).toBeNull());
    const chat = within(screen.getByRole("list", { name: "Messages" }));
    expect(chat.getByText("You chose its name.")).toBeTruthy();
    expect(chat.queryByText(/ask_owner/)).toBeNull();
    const asked = fake.conversation.messages.at(-1);
    expect(asked?.fromKind).toBe("system");
    expect(asked?.body).toContain("Milo");
    // The words about what it does stay in the chat.
    expect(screen.getByText("I am your main assistant here in Botloft.")).toBeTruthy();
  });

  test("the owner can write a name of their own", async () => {
    const fake = await created();
    fireEvent.change(screen.getByRole("textbox", { name: "Another name" }), {
      target: { value: "  Capitu " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use this name" }));
    await screen.findByRole("heading", { level: 1, name: "Capitu" });
    expect(main(fake)?.name).toBe("Capitu");
  });

  test("an assistant that already talked is made the main one with no welcome", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
    await fake.call("messages.send", { botId: ana.id, body: "Hello" });
    await fake.call("assistants.setMain", { botId: ana.id });
    expect(fake.chat.items.some((item) => item.body.kind === "notice")).toBe(false);
    await expect(fake.call("assistants.meet", { botId: ana.id, name: "Lia" })).rejects.toThrow(
      /answered already/,
    );
  });

  test("the names offered start with its own, and the greeting uses a first name", () => {
    expect(offeredNames("Milo", ["Juno", "Milo", "Skye", "Remy"])).toEqual([
      "Milo",
      "Juno",
      "Skye",
    ]);
    expect(firstName("Maria Clara Souza")).toBe("Maria");
    expect(firstName("  ")).toBe("");
    expect(firstName(undefined)).toBe("");
  });
});

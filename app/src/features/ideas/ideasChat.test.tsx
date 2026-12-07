import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { renderApp } from "../../test/app";
import { leaveSubjectOpen, mainShown, shownConversation } from "../../test/conversations";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const START =
  "I want to tidy a folder on this computer. Show me the plan before you move anything. Before you start, ask me what you need to know.";

/** The main assistant Ana, with a second conversation of hers left open. */
async function withSubjectOpen() {
  const fake = new FakeBotloft();
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  const subject = await leaveSubjectOpen(fake, ana.id);
  renderApp(fake);
  const list = await screen.findByRole("navigation", { name: "Crews" });
  fireEvent.click(await within(list).findByRole("button", { name: /^Ana/ }));
  await screen.findByRole("heading", { level: 1, name: "Ana" });
  expect(shownConversation(ana.id)).toBe(subject);
  return { fake, ana };
}

/** "Let's go" in the open idea; the message is the owner's, with no conversation named. */
async function go(fake: FakeBotloft, title: string) {
  const dialog = await screen.findByRole("dialog", { name: title });
  fireEvent.click(within(dialog).getByRole("button", { name: "Let's go" }));
  await waitFor(() => expect(fake.conversation.messages.at(-1)?.body).toBe(START));
  const sent = fake.calls.filter((call) => call.method === "messages.send");
  expect(sent.at(-1)?.params).not.toHaveProperty("conversationId");
}

describe("an idea goes to the main conversation (spec 49.3)", () => {
  test("from the Ideas tab: the chat shows the main conversation, with the idea in it", async () => {
    const { fake, ana } = await withSubjectOpen();
    fireEvent.click(screen.getByRole("tab", { name: "Ideas" }));
    const group = screen.getByRole("region", { name: "My computer" });
    fireEvent.click(within(group).getByRole("button", { name: /^Tidy a folder/ }));
    await go(fake, "Tidy a folder");
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true"),
    );
    expect(mainShown(ana.id)).toBe(true);
    expect(await screen.findByText(START)).toBeTruthy();
  });

  test("from the empty chat of another conversation: the main one opens too", async () => {
    const { fake, ana } = await withSubjectOpen();
    const starters = await screen.findByRole("region", { name: "Some ideas to start" });
    fireEvent.click(within(starters).getByRole("button", { name: "Tidy a folder" }));
    await go(fake, "Tidy a folder");
    await waitFor(() => expect(mainShown(ana.id)).toBe(true));
    expect(await screen.findByText(START)).toBeTruthy();
  });
});

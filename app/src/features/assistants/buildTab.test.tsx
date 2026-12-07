import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

/** A crew, the Maker, and the main assistant Juno with its chat open. */
async function withJuno() {
  const fake = new FakeBotloft();
  fake.addCrew("Ops");
  fake.maker.ensure();
  const juno = await fake.call("bots.create", { name: "Juno", role: "Helps", instructions: "" });
  await fake.call("assistants.setMain", { botId: juno.id });
  fake.setBotState(juno.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("^Juno");
  await screen.findByRole("heading", { level: 1, name: "Juno" });
  return { fake, juno };
}

const tabs = () => within(screen.getByRole("tablist", { name: "Juno" }));
const tabNames = () =>
  tabs()
    .getAllByRole("tab")
    .map((tab) => tab.textContent);
const selected = (name: string) =>
  expect(tabs().getByRole("tab", { name }).getAttribute("aria-selected")).toBe("true");
const built = (fake: FakeBotloft, botId: string) =>
  fake
    .call("conversations.list", { botId })
    .then((list) => list.filter((each) => each.title === "Build crews"));

describe("the main assistant's tab for building crews (spec 49.9)", () => {
  test("it sits beside News, and Routines is the last tab", async () => {
    await withJuno();
    expect(tabNames()).toEqual(["Chat", "News", "Build crews", "Ideas", "Following", "Routines"]);
  });

  test("the tab is its conversation for building crews, made once", async () => {
    const { fake, juno } = await withJuno();
    fireEvent.click(tabs().getByRole("tab", { name: "Build crews" }));
    expect(await screen.findByText("Tell me what you do, and I build your crews")).toBeTruthy();
    selected("Build crews");
    expect(await built(fake, juno.id)).toHaveLength(1);

    // Back to the chat, then to the tab again: the same conversation.
    fireEvent.click(tabs().getByRole("tab", { name: "Chat" }));
    await waitFor(() => selected("Chat"));
    expect(screen.queryByText("Tell me what you do, and I build your crews")).toBeNull();
    fireEvent.click(tabs().getByRole("tab", { name: "Build crews" }));
    await screen.findByText("Tell me what you do, and I build your crews");
    expect(await built(fake, juno.id)).toHaveLength(1);
  });

  test("two quick clicks make one conversation", async () => {
    const { fake, juno } = await withJuno();
    const tab = tabs().getByRole("tab", { name: "Build crews" });
    fireEvent.click(tab);
    fireEvent.click(tab);
    await screen.findByText("Tell me what you do, and I build your crews");
    expect(await built(fake, juno.id)).toHaveLength(1);
  });

  test("choosing the subject from New conversation selects the tab", async () => {
    await withJuno();
    const header = screen.getByRole("heading", { level: 1, name: "Juno" }).closest("header");
    fireEvent.click(
      within(header as HTMLElement).getByRole("button", { name: "New conversation" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "New conversation" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Build crews/ }));
    await screen.findByText("Tell me what you do, and I build your crews");
    selected("Build crews");
  });

  test("an agent that is not the main one has no such tab", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    await fake.call("bots.create", { name: "Ana", role: "Helps", instructions: "" });
    renderApp(fake);
    await crewOpened("Ops");
    openBot("^Ana");
    await screen.findByRole("heading", { level: 1, name: "Ana" });
    const names = within(screen.getByRole("tablist", { name: "Ana" }))
      .getAllByRole("tab")
      .map((tab) => tab.textContent);
    expect(names).not.toContain("Build crews");
  });
});

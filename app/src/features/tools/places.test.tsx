// The agency and the agents' tools as places of the rail (spec 15.1).

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, openTab, rail, renderApp } from "../../test/app";

afterEach(cleanup);

async function opened(fake: FakeBotloft, name: string) {
  renderApp(fake);
  await screen.findByRole("navigation", { name: "Places" });
  fireEvent.click(await within(rail()).findByRole("button", { name }));
  return screen.findByRole("heading", { level: 1, name });
}

const adds = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "catalog.add").map((call) => call.params);

describe("the agency on the rail", () => {
  test("adds a role to the crew picked, and to another one again", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const kitchen = fake.addCrew("Kitchen");
    await opened(fake, "Agent agency");
    fireEvent.click(await screen.findByRole("button", { name: "Add to crew: Designer" }));
    expect(await screen.findByText("Designer joined the crew")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Add to/, expanded: false }));
    fireEvent.click(screen.getByRole("option", { name: "Kitchen" }));
    // There, nobody joined yet.
    expect(screen.queryByText("Designer joined the crew")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add to crew: Designer" }));
    await waitFor(() => expect(adds(fake)).toHaveLength(2));
    expect(adds(fake)).toMatchObject([{ crewId: ops.id }, { crewId: kitchen.id }]);
  });

  test("starts at the crew the owner was in, or at none from an assistant", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    const kitchen = fake.addCrew("Kitchen");
    await fake.call("bots.create", { name: "Nina", role: "", instructions: "" });
    renderApp(fake);
    await crewOpened("Kitchen");
    const into = () => screen.getByRole("button", { name: /^Add to/, expanded: false });
    fireEvent.click(within(rail()).getByRole("button", { name: "Agent agency" }));
    await screen.findByRole("heading", { level: 1, name: "Agent agency" });
    expect(into().textContent).toContain(kitchen.name);
    // Another place of the rail in between changes nothing.
    fireEvent.click(within(rail()).getByRole("button", { name: "Library" }));
    fireEvent.click(within(rail()).getByRole("button", { name: "Agent agency" }));
    expect(into().textContent).toContain(kitchen.name);

    openBot("Nina");
    fireEvent.click(within(rail()).getByRole("button", { name: "Agent agency" }));
    await waitFor(() => expect(into().textContent).toContain("My assistants, with no crew"));
  });

  test("before the first crew, a role becomes an assistant", async () => {
    const fake = new FakeBotloft();
    await opened(fake, "Agent agency");
    const add = await screen.findByRole("button", { name: "Add as an assistant: Designer" });
    fireEvent.click(add);
    await waitFor(() => expect(adds(fake)).toHaveLength(1));
    expect(adds(fake)[0]).not.toHaveProperty("crewId");
  });
});

describe("the tools on the rail", () => {
  test("gathers the tools, the logins, the skills and the plugins, a tab each", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    await opened(fake, "Tools");
    const kinds = screen.getByRole("tablist", { name: "Kinds of tools" });
    const tabs = within(kinds).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Tools", "Logins", "Skills", "Plugins"]);
    expect(screen.getByRole("tabpanel", { name: "Tools" })).toBeDefined();
    openTab("Skills");
    expect(screen.getByRole("tabpanel", { name: "Skills" })).toBeDefined();
    expect(await screen.findByText(/^The skills of your own Claude Code/)).toBeDefined();
  });
});

import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { crewOpened, openBot, rail, renderApp } from "../test/app";
import { prefs } from "./prefs";

afterEach(() => {
  cleanup();
  prefs.sidebar.reset();
});

const list = () => screen.getByRole("navigation", { name: "Crews", hidden: true });
const slot = () => list().closest(".sidebar-slot") as HTMLElement;
const place = (name: string) => within(rail()).getByRole("button", { name });

describe("the rail", () => {
  test("goes to each place and marks the one open", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    expect(place("Home").getAttribute("aria-current")).toBeNull();

    fireEvent.click(place("Routines"));
    expect(place("Routines").getAttribute("aria-current")).toBe("page");
    for (const name of ["Library", "Connections", "Agent agency", "Tools"]) {
      fireEvent.click(place(name));
      expect(place(name).getAttribute("aria-current")).toBe("page");
      expect(await screen.findByRole("heading", { level: 1, name })).toBeDefined();
    }
    fireEvent.click(place("Search"));
    expect(await screen.findByRole("searchbox", { name: "Search the chats" })).toBeDefined();
    fireEvent.click(place("Home"));
    expect(place("Home").getAttribute("aria-current")).toBe("page");
    expect(place("Search").getAttribute("aria-current")).toBeNull();
    // What waits lives on the home (spec 23.5): there is no inbox of its own.
    expect(within(rail()).queryByRole("button", { name: "Inbox" })).toBeNull();
  });

  test("stays while the list is hidden, Home counts what waits and brings the list back", async () => {
    const fake = new FakeBotloft();
    const scout = fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Hide the agents list" }));
    expect(slot().dataset.open).toBe("false");
    act(() => {
      fake.questions.ask(scout.id, "Which client first?");
    });
    expect(place("Home").getAttribute("title")).toBe("1 thing waits for you");
    expect(place("Home").textContent).toContain("1 thing waits for you");

    fireEvent.click(place("Home"));
    expect(slot().dataset.open).toBe("true");
  });
});

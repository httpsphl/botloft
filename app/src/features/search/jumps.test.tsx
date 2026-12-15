// The search's "Go to" (spec 8.8): agents, crews and parts of Settings
// found by name in the app, the keyboard across them and the chats'
// results, and what never shows there.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { prefs } from "../../shell/prefs";
import { crewOpened, renderApp } from "../../test/app";

afterEach(() => {
  cleanup();
  prefs.showMaker.reset();
  localStorage.removeItem("botloft.seen");
  localStorage.removeItem("botloft.conversations");
});

/**
 * Ops with Scout and Revisão, Kitchen with Cook (not "Home", the name of
 * the home's own heading); Scout wrote about a report.
 */
function world() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const kitchen = fake.addCrew("Kitchen");
  const scout = fake.addBot(ops.id, "Scout");
  const review = fake.addBot(ops.id, "Revisão");
  const cook = fake.addBot(kitchen.id, "Cook");
  for (const bot of [scout, review, cook]) {
    fake.setBotState(bot.id, "idle");
  }
  const reply = fake.chat.reply(scout.id, "The scout report is ready.");
  fake.chat.reply(scout.id, "Sábado vai chover.");
  return { fake, scout, review, cook, reply };
}

const field = () => screen.getByLabelText("Search the chats") as HTMLInputElement;
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const key = (name: string) => fireEvent.keyDown(field(), { key: name });
const goTo = () => screen.getByRole("listbox", { name: "Go to" });
const names = () =>
  within(goTo())
    .getAllByRole("option")
    .map((option) => option.getAttribute("aria-label"));
const searches = (fake: FakeBotloft) => fake.calls.filter((call) => call.method === "chat.search");

/** The app on Ops, then Ctrl+K. */
async function opened(fake: FakeBotloft) {
  renderApp(fake);
  await crewOpened("Ops");
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  await screen.findByLabelText("Search the chats");
}

describe("going to places from the search (spec 8.8)", () => {
  test("with nothing typed, the agents opened last come first, above the hint", async () => {
    const { fake, scout, cook } = world();
    localStorage.setItem("botloft.seen", JSON.stringify({ [scout.id]: 1_000, [cook.id]: 2_000 }));
    await opened(fake);
    type("");
    expect(names().slice(0, 3)).toEqual(["Cook, Kitchen", "Scout, Ops", "Revisão, Ops"]);
    expect(screen.getByText(/Finds words in what you/)).toBeDefined();
    expect(searches(fake)).toHaveLength(0);
  });

  test("an agent opened on another conversation counts as opened then", async () => {
    const { fake, scout, cook } = world();
    localStorage.setItem("botloft.conversations", JSON.stringify({ [scout.id]: "cnv_trip" }));
    localStorage.setItem("botloft.seen", JSON.stringify({ [cook.id]: 2_000, cnv_trip: 3_000 }));
    await opened(fake);
    type("");
    expect(names().slice(0, 3)).toEqual(["Scout, Ops", "Cook, Kitchen", "Revisão, Ops"]);
  });

  test("an agent is found by part of its name, and Enter opens its chat", async () => {
    const { fake } = world();
    await opened(fake);
    type("sco");
    expect(names()[0]).toBe("Scout, Ops");
    key("Enter");
    expect(await screen.findByRole("heading", { level: 1, name: "Scout" })).toBeDefined();
    expect(searches(fake)).toHaveLength(0);
  });

  test("a crew opens its page", async () => {
    const { fake } = world();
    await opened(fake);
    type("kitch");
    expect(names()[0]).toBe("Kitchen, Crew");
    key("Enter");
    expect(await screen.findByRole("heading", { level: 1, name: "Kitchen" })).toBeDefined();
  });

  test("a part of Settings opens Settings on it", async () => {
    const { fake } = world();
    await opened(fake);
    type("notif");
    expect(names()[0]).toBe("Notifications, Settings");
    key("Enter");
    const page = await screen.findByRole("region", { name: "Settings" });
    expect(
      within(page).getByRole("tab", { name: "Notifications" }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  test("one letter is enough for places, not for the chats", async () => {
    const { fake } = world();
    await opened(fake);
    type("s");
    expect(names()).toContain("Scout, Ops");
    expect(screen.getByText("Type at least 2 letters")).toBeDefined();
    expect(searches(fake)).toHaveLength(0);
  });

  test("accents and case do not count", async () => {
    const { fake } = world();
    await opened(fake);
    type("REVISAO");
    expect(names()[0]).toBe("Revisão, Ops");
  });

  test("the arrows go from the places to the results, and Enter opens a result there", async () => {
    const { fake, scout, reply } = world();
    await opened(fake);
    type("scout");
    const results = await screen.findByRole("list", { name: "Results" });
    expect(names()).toEqual(["Scout, Ops"]);
    key("ArrowDown");
    const hit = within(results).getByRole("button", { name: /Scout/ });
    expect(field().getAttribute("aria-activedescendant")).toBe(hit.id);
    key("Enter");
    const chat = await screen.findByRole("list", { name: "Messages" });
    expect(
      fake.calls.some(
        (call) =>
          call.method === "chat.history" &&
          (call.params as { until?: string }).until === reply.id &&
          (call.params as { botId: string }).botId === scout.id,
      ),
    ).toBe(true);
    const found = within(chat).getByText("The scout report is ready.").closest("li");
    await waitFor(() => expect(found?.className).toContain("search-focus"));
  });

  test("a result whose agent is gone since is no row for the arrows", async () => {
    const { fake, cook } = world();
    fake.chat.reply(cook.id, "The scout asked for soup.");
    await opened(fake);
    type("scout");
    const results = await screen.findByRole("list", { name: "Results" });
    expect(within(results).getAllByRole("button")).toHaveLength(2);
    await fake.call("bots.delete", { botId: cook.id, recycleFolder: false });
    await waitFor(() => expect(within(results).getAllByRole("button")).toHaveLength(1));
    // One place and one result: Down twice comes back to the place.
    key("ArrowDown");
    const hit = within(results).getByRole("button", { name: /Scout/ });
    expect(field().getAttribute("aria-activedescendant")).toBe(hit.id);
    key("ArrowDown");
    expect(within(goTo()).getAllByRole("option")[0]?.getAttribute("aria-selected")).toBe("true");
  });

  test("Up from the first row goes around to the last, which the field points at", async () => {
    const { fake } = world();
    await opened(fake);
    type("k");
    const options = within(goTo()).getAllByRole("option");
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    key("ArrowUp");
    const last = options.at(-1) as HTMLElement;
    expect(last.getAttribute("aria-selected")).toBe("true");
    expect(field().getAttribute("aria-activedescendant")).toBe(last.id);
    expect(document.activeElement).toBe(field());
  });

  test("before a new query is searched, the arrows skip the old results", async () => {
    const { fake } = world();
    await opened(fake);
    type("sabado");
    await screen.findByRole("list", { name: "Results" });
    type("cook");
    // Cook is the only row: down goes around to it, not to an old result.
    key("ArrowDown");
    key("Enter");
    expect(await screen.findByRole("heading", { level: 1, name: "Cook" })).toBeDefined();
    const atAPoint = fake.calls.filter(
      (call) =>
        call.method === "chat.history" && (call.params as { until?: string }).until !== undefined,
    );
    expect(atAPoint).toHaveLength(0);
  });

  test("a new query with no place and old results on screen opens nothing", async () => {
    const { fake } = world();
    await opened(fake);
    type("sabado");
    await screen.findByRole("list", { name: "Results" });
    type("zzzz");
    key("Enter");
    expect(screen.getByRole("region", { name: "Search" })).toBeDefined();
    expect(screen.queryByRole("list", { name: "Messages" })).toBeNull();
  });

  test("the crew chosen for the chats leaves the places alone", async () => {
    const { fake } = world();
    await opened(fake);
    type("");
    fireEvent.click(screen.getByRole("button", { name: /All crews/ }));
    fireEvent.click(screen.getByRole("option", { name: "Ops" }));
    type("cook");
    expect(names()[0]).toBe("Cook, Kitchen");
  });
});

describe("what the places leave out", () => {
  async function withMakerAndAna() {
    const { fake } = world();
    fake.maker.ensure();
    const ana = await fake.call("bots.create", { name: "Ana", role: "Helps", instructions: "" });
    return { fake, ana };
  }

  test("Botloft's hidden crews never show; an assistant shows as an agent", async () => {
    const { fake } = await withMakerAndAna();
    await opened(fake);
    type("ana");
    expect(names()).toContain("Ana, Assistant");
    expect(names()).not.toContain("Ana, Crew");
    type("maker");
    expect(names()).toContain("The Maker");
    expect(names()).not.toContain("Maker, Crew");
  });

  test("the Maker is not there when the list hides it", async () => {
    const { fake } = await withMakerAndAna();
    prefs.showMaker.set(false);
    await opened(fake);
    type("maker");
    expect(screen.queryByRole("option", { name: "The Maker" })).toBeNull();
  });

  test("the Maker is not there with a main assistant, and its part has the new name", async () => {
    const { fake, ana } = await withMakerAndAna();
    await fake.call("assistants.setMain", { botId: ana.id });
    await opened(fake);
    type("maker");
    expect(screen.queryByRole("option", { name: "The Maker" })).toBeNull();
    type("building");
    expect(names()).toContain("Building crews, Settings");
  });

  test("a server has no Logins to go to", async () => {
    const { fake } = world();
    fake.system = { ...fake.system, server: true };
    await opened(fake);
    type("logins");
    expect(screen.queryByRole("option", { name: "Logins, Settings" })).toBeNull();
  });

  test("before the first crew, Ctrl+K shows the search and Settings is a place", async () => {
    const fake = new FakeBotloft();
    renderApp(fake);
    await screen.findByRole("navigation", { name: "Places" });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await screen.findByLabelText("Search the chats");
    // Not General, where Settings opens anyway.
    type("notif");
    expect(names()[0]).toBe("Notifications, Settings");
    key("Enter");
    const page = await screen.findByRole("region", { name: "Settings" });
    expect(
      within(page).getByRole("tab", { name: "Notifications" }).getAttribute("aria-selected"),
    ).toBe("true");
  });
});

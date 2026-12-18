// The library's list (spec 51): documents and files as one, the search and
// the filters over them, and the days they are kept by.

import { describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { byDay, daysAgo, entriesOf, groupsIn, matching } from "./entries";

const HOUR = 3_600_000;

async function world() {
  const fake = new FakeBotloft();
  fake.now = new Date(2026, 4, 20, 15).getTime();
  const ops = fake.addCrew("Ops");
  const kitchen = fake.addCrew("Cozinha");
  const scout = fake.addBot(ops.id, "Scout");
  const cook = fake.addBot(kitchen.id, "Cook");
  fake.files.add(scout.id, "sales.csv", { writtenByBot: true, at: fake.now - 2 * HOUR });
  fake.files.add(cook.id, "Pão.png", { folder: "menu", at: fake.now - 30 * HOUR });
  fake.cards.document(cook.id, { kind: "plan", summary: "A menu for the winter." }, "Menu", [
    { type: "text", text: "Soup." },
  ]);
  const library = await fake.call("library.list");
  const bots = Object.fromEntries(fake.bots);
  const crews = Object.fromEntries(fake.crews);
  return { fake, library, bots, crews, ops, scout };
}

const titles = (entries: { title: string }[]) => entries.map((entry) => entry.title);

describe("what the library lists", () => {
  test("documents and files are one list, newest first, each with whose it is", async () => {
    const { library, bots, crews } = await world();
    const entries = entriesOf(library, bots, crews);
    expect(titles(entries)).toEqual(["Menu", "sales.csv", "Pão.png"]);
    expect(entries.map((entry) => [entry.bot.name, entry.crew.name, entry.own])).toEqual([
      ["Cook", "Cozinha", true],
      ["Scout", "Ops", true],
      ["Cook", "Cozinha", false],
    ]);
  });

  test("what belongs to an agent the app does not know is left out", async () => {
    const { library, bots, crews, scout } = await world();
    const { [scout.id]: _, ...others } = bots;
    expect(titles(entriesOf(library, others, crews))).toEqual(["Menu", "Pão.png"]);
  });

  test("the search takes every word, in the name, what it is about and whose it is", async () => {
    const { library, bots, crews, ops } = await world();
    const entries = entriesOf(library, bots, crews);
    expect(titles(matching(entries, "pao", null))).toEqual(["Pão.png"]);
    expect(titles(matching(entries, "WINTER menu", null))).toEqual(["Menu"]);
    expect(titles(matching(entries, "cook menu", null))).toEqual(["Menu"]);
    // In the crew's folder, and nobody is known to have made it.
    expect(titles(matching(entries, "cozinha menu", null))).toEqual(["Menu", "Pão.png"]);
    // By what the row calls the crew.
    const placeOf = () => "Assistant";
    expect(titles(matching(entries, "assistant", null, placeOf))).toEqual(["Menu", "sales.csv"]);
    expect(matching(entries, "cook sales", null)).toEqual([]);
    expect(titles(matching(entries, "  ", ops.id))).toEqual(["sales.csv"]);
  });

  test("only the kinds that are there have a chip, with how many", async () => {
    const { library, bots, crews } = await world();
    expect(groupsIn(entriesOf(library, bots, crews))).toEqual([
      { group: "images", count: 1 },
      { group: "documents", count: 1 },
      { group: "sheets", count: 1 },
    ]);
  });

  test("the list goes by day", async () => {
    const { fake, library, bots, crews } = await world();
    const days = byDay(entriesOf(library, bots, crews));
    expect(days.map((day) => [daysAgo(day.day, fake.now), titles(day.entries)])).toEqual([
      [0, ["Menu", "sales.csv"]],
      [1, ["Pão.png"]],
    ]);
  });
});

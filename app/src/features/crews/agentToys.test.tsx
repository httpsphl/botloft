import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

const shapesIn = (element: Element) =>
  [...element.querySelectorAll("[data-shape]")].map((toy) => toy.getAttribute("data-shape"));

/** Ops with Scout as a cat and Writer as a drop. */
function ops() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const scout = fake.addBot(crew.id, "Scout");
  const writer = fake.addBot(crew.id, "Writer");
  fake.bot(scout.id).shape = "cat";
  fake.bot(writer.id).shape = "drop";
  return { fake, scout };
}

describe("every agent in its own toy, never the flame by default (spec 44.8)", () => {
  test("on a crew's card on Home", async () => {
    const { fake } = ops();
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(within(sidebar()).getByRole("button", { name: "Crews" }));
    const page = await screen.findByRole("region", { name: "Home" });
    const card = within(page).getByRole("button", { name: /^Ops/ });
    expect(shapesIn(card)).toEqual(["cat", "drop"]);
  });

  test("on an archived agent in Settings", async () => {
    const { fake, scout } = ops();
    await fake.call("bots.archive", { botId: scout.id });
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    const dialog = screen.getByRole("region", { name: "Settings" });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Archived" }));
    const list = await within(dialog).findByRole("list", { name: "Archived" });
    expect(shapesIn(list)).toEqual(["cat"]);
  });
});

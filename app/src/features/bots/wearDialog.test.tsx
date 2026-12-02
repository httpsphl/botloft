import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { NO_WEAR } from "../../lib/mascot";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

async function editScout(lead = false) {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const scout = fake.addBot(crew.id, "Scout");
  if (lead) fake.crew(crew.id).leadBotId = scout.id;
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("heading", { level: 1, name: "Scout" });
  fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
  return { fake, crew, scout, dialog: screen.getByRole("dialog", { name: "Edit Scout" }) };
}

const press = (scope: HTMLElement, name: string) =>
  fireEvent.click(within(scope).getByRole("button", { name }));

describe("an agent's accessories", () => {
  test("it wears its crew's until it gets its own, and goes back to them", async () => {
    const { fake, scout, dialog } = await editScout();
    expect(
      within(dialog).getByRole("button", { name: "The crew's" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).queryByRole("group", { name: "Hat" })).toBeNull();
    press(dialog, "Its own");
    press(within(dialog).getByRole("group", { name: "Hat" }), "Beret");
    press(within(dialog).getByRole("group", { name: "Headphones" }), "On");
    press(dialog, "Save");
    await waitFor(() =>
      expect(fake.bot(scout.id).wear).toEqual({ hat: "beret", glasses: "none", headphones: true }),
    );

    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    const again = screen.getByRole("dialog", { name: "Edit Scout" });
    press(again, "The crew's");
    press(again, "Save");
    await waitFor(() => expect(fake.bot(scout.id).wear).toBeNull());
  });

  test("the chief is told it wears the crown, which is never offered", async () => {
    const { dialog } = await editScout(true);
    expect(within(dialog).getByText("As the crew's chief, it wears the crown.")).toBeDefined();
    press(dialog, "Its own");
    expect(within(dialog).queryByRole("button", { name: "Crown" })).toBeNull();
    expect(
      within(dialog).getByText("The shape comes from the role: each kind of work has its own."),
    ).toBeDefined();
  });
});

describe("a crew's accessories", () => {
  test("the owner picks them in the crew dialog", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    fake.addBot(crew.id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: /^Ops/ }), {
      clientX: 100,
      clientY: 100,
    });
    const menu = screen.getByRole("menu", { name: "Actions for Ops" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit crew" }));
    const dialog = await screen.findByRole("dialog");
    expect(fake.crew(crew.id).wear).toEqual(NO_WEAR);
    press(within(dialog).getByRole("group", { name: "Glasses" }), "Round");
    press(dialog, "Save");
    await waitFor(() => expect(fake.crew(crew.id).wear).toEqual({ ...NO_WEAR, glasses: "round" }));
  });
});

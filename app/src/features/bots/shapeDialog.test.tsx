import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

/** The shapes the dialog offers. */
const shapes = (dialog: HTMLElement) =>
  within(within(dialog).getByRole("group", { name: "Shape" }));

const botNamed = (fake: FakeBotloft, name: string) =>
  [...fake.bots.values()].find((bot) => bot.name === name);

function fill(dialog: HTMLElement, name: string, role: string) {
  fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: name } });
  fireEvent.change(within(dialog).getByLabelText("Role"), { target: { value: role } });
}

describe("the shape of an agent the owner creates (spec 44.2)", () => {
  test("every shape but the chief's star, one already picked, and the owner's pick wins", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    const [button] = await screen.findAllByRole("button", { name: "New agent" });
    fireEvent.click(button as HTMLElement);
    const dialog = await screen.findByRole("dialog", { name: "New agent" });

    const offered = shapes(dialog).getAllByRole("button");
    expect(offered).toHaveLength(15);
    expect(shapes(dialog).queryByRole("button", { name: "Star" })).toBeNull();
    expect(offered.filter((shape) => shape.getAttribute("aria-pressed") === "true")).toHaveLength(
      1,
    );
    expect(
      within(dialog).getByText("An agent a chief or the Maker creates gets the shape of its work."),
    ).toBeDefined();

    // A writer's role would give the drop: the owner's hexagon wins.
    fireEvent.click(shapes(dialog).getByRole("button", { name: "Hexagon" }));
    expect(
      shapes(dialog).getByRole("button", { name: "Hexagon" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fill(dialog, "Ledger", "Writes the posts");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create agent" }));
    await waitFor(() => expect(botNamed(fake, "Ledger")?.shape).toBe("hexagon"));
  });

  test("a new assistant too", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    renderApp(fake);
    const list = await screen.findByRole("navigation", { name: "Crews" });
    fireEvent.click(await within(list).findByRole("button", { name: "New assistant" }));
    const dialog = await screen.findByRole("dialog", { name: "New assistant" });
    fireEvent.click(shapes(dialog).getByRole("button", { name: "Cat" }));
    fill(dialog, "Ana", "Keeps my agenda");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create agent" }));
    await waitFor(() => expect(botNamed(fake, "Ana")?.shape).toBe("cat"));
  });
});

describe("the shape of an agent the owner edits", () => {
  async function edit(lead: boolean) {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    const scout = fake.addBot(crew.id, "Scout");
    fake.bot(scout.id).shape = "circle";
    if (lead) fake.crew(crew.id).leadBotId = scout.id;
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    await screen.findByRole("heading", { level: 1, name: "Scout" });
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    return { fake, scout, dialog: screen.getByRole("dialog", { name: "Edit Scout" }) };
  }

  test("starts on its shape and keeps the one the owner picks", async () => {
    const { fake, scout, dialog } = await edit(false);
    expect(
      shapes(dialog).getByRole("button", { name: "Circle" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(shapes(dialog).getByRole("button", { name: "Cloud" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(scout.id).shape).toBe("cloud"));
    expect(fake.bot(scout.id).wear).toBeNull();
  });

  test("a chief is the star, with no shape to pick", async () => {
    const { dialog } = await edit(true);
    expect(within(dialog).queryByRole("group", { name: "Shape" })).toBeNull();
    expect(within(dialog).getByText("As the crew's chief, it is the star.")).toBeDefined();
  });
});

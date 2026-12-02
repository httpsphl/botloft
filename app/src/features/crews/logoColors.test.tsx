import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A crew with one agent and a logo whose colors the fake reads. */
async function crewWithLogo() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Bakery");
  const ana = fake.addBot(crew.id, "Ana");
  const saved = await fake.call("crews.setLogo", {
    crewId: crew.id,
    image: { mediaType: "image/png", data: "iVBORw0KGgo" },
  });
  return { fake, crew, ana, palette: saved.logo?.palette ?? [] };
}

async function editCrew(name: string) {
  fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: new RegExp(`^${name}`) }), {
    clientX: 100,
    clientY: 100,
  });
  const menu = screen.getByRole("menu", { name: `Actions for ${name}` });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit crew" }));
  return screen.findByRole("dialog", { name: "Edit crew" });
}

describe("the crew's agents' colors (spec 44.5)", () => {
  test("the crew's dialog shows the logo's and paints the agents on save", async () => {
    const { fake, crew, ana, palette } = await crewWithLogo();
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editCrew("Bakery");
    const colors = within(dialog).getByRole("list", { name: "Colors from the logo" });
    expect(within(colors).getAllByRole("listitem")).toHaveLength(palette.length);
    expect(fake.bot(ana.id).color).not.toBe(palette[0]);
    expect(
      within(dialog).getByRole("button", { name: "As they are" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Logo colors" }));
    expect(within(dialog).getByText("On save, the agents look like this.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(ana.id).color).toBe(palette[0]));
    expect(fake.calls).toContainEqual(
      expect.objectContaining({
        method: "crews.paintAgents",
        params: { crewId: crew.id, colors: "logo" },
      }),
    );
  });

  test("varied colors bring the agents back from the logo's", async () => {
    const { fake, crew, ana, palette } = await crewWithLogo();
    const before = fake.bot(ana.id).color;
    await fake.call("crews.paintAgents", { crewId: crew.id, colors: "logo" });
    expect(fake.bot(ana.id).color).toBe(palette[0]);
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editCrew("Bakery");
    fireEvent.click(within(dialog).getByRole("button", { name: "Varied colors" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(ana.id).color).toBe(before));
  });

  test("saving without the switch leaves the agents' colors alone", async () => {
    const { fake, ana } = await crewWithLogo();
    const before = fake.bot(ana.id).color;
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editCrew("Bakery");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.bot(ana.id).color).toBe(before);
    expect(fake.calls.map((call) => call.method)).not.toContain("crews.paintAgents");
  });

  test("a logo of only white, black and gray says it has no colors to give", async () => {
    const { fake, crew } = await crewWithLogo();
    const logo = fake.crew(crew.id).logo;
    if (logo) logo.palette = [];
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editCrew("Bakery");
    expect(within(dialog).getByText(/This logo has only white, black or gray/)).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Logo colors" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Varied colors" })).toBeTruthy();
  });

  test("the agent's dialog offers the crew's logo colors first", async () => {
    const { fake, ana, palette } = await crewWithLogo();
    renderApp(fake);
    await crewOpened("Bakery");
    openBot("Ana");
    await screen.findByRole("heading", { level: 1, name: "Ana" });
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Ana" });
    expect(within(dialog).getByText("The crew's logo colors")).toBeTruthy();
    const brand = palette[1] ?? "";
    fireEvent.click(within(dialog).getByRole("button", { name: `Color ${brand}` }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(ana.id).color).toBe(brand));
  });
});

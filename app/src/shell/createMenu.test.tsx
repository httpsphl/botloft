// "Create" on the rail (spec 15.1): a new agent, crew or routine from
// anywhere, the agent going where the owner is or picks.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { BOT_SHAPES } from "../lib/mascot";
import { crewOpened, openBot, rail, renderApp } from "../test/app";

afterEach(cleanup);

const button = () => within(rail()).getByRole("button", { name: "Create" });
const item = (name: string) => screen.getByRole("menuitem", { name }) as HTMLButtonElement;
const choose = (name: string) => {
  fireEvent.click(button());
  fireEvent.click(item(name));
};

function world() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const kitchen = fake.addCrew("Kitchen");
  fake.addBot(ops.id, "Scout");
  fake.addBot(kitchen.id, "Cook");
  return { fake, ops, kitchen };
}

describe("the Create menu", () => {
  test("makes an agent in the crew on screen, or in the one picked", async () => {
    const { fake, ops, kitchen } = world();
    renderApp(fake);
    await crewOpened("Kitchen");
    choose("New agent");
    const dialog = await screen.findByRole("dialog", { name: "New agent" });
    const crew = within(dialog).getByLabelText("Crew") as HTMLSelectElement;
    expect(crew.value).toBe(kitchen.id);
    expect([...crew.options].map((option) => option.textContent)).toEqual([
      "Ops",
      "Kitchen",
      "No crew, an assistant just for you",
    ]);
    fireEvent.change(crew, { target: { value: ops.id } });
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: "Mia" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create agent" }));
    await waitFor(() => expect([...fake.bots.values()].some((b) => b.name === "Mia")).toBe(true));
    expect([...fake.bots.values()].find((bot) => bot.name === "Mia")?.crewId).toBe(ops.id);
  });

  test("makes an assistant when no crew is picked", async () => {
    const { fake } = world();
    renderApp(fake);
    await crewOpened("Ops");
    choose("New agent");
    const dialog = await screen.findByRole("dialog", { name: "New agent" });
    fireEvent.change(within(dialog).getByLabelText("Crew"), { target: { value: "" } });
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: "Ana" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Create/ }));
    await waitFor(() =>
      expect(fake.calls.filter((call) => call.method === "bots.create")).toHaveLength(1),
    );
    const [call] = fake.calls.filter((each) => each.method === "bots.create");
    expect(call?.params).toMatchObject({ name: "Ana" });
    expect(call?.params).not.toHaveProperty("crewId");
  });

  test("the shape suggested follows the crew picked, until the owner picks one", async () => {
    const { fake, ops, kitchen } = world();
    for (const shape of BOT_SHAPES) {
      // Each crew has every shape but one, and not the same one.
      if (shape !== "cat") fake.addBot(ops.id, `O ${shape}`).shape = shape;
      if (shape !== "circle") fake.addBot(kitchen.id, `K ${shape}`).shape = shape;
    }
    renderApp(fake);
    await crewOpened("Ops");
    choose("New agent");
    const dialog = await screen.findByRole("dialog", { name: "New agent" });
    const pressed = (name: string) =>
      within(dialog).getByRole("button", { name }).getAttribute("aria-pressed");
    const crew = within(dialog).getByLabelText("Crew");
    expect(pressed("Cat")).toBe("true");
    fireEvent.change(crew, { target: { value: kitchen.id } });
    expect(pressed("Circle")).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hexagon" }));
    fireEvent.change(crew, { target: { value: ops.id } });
    expect(pressed("Hexagon")).toBe("true");
  });

  test("makes a routine, the agent on screen first", async () => {
    const { fake } = world();
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Cook");
    choose("New routine");
    expect(await screen.findByRole("dialog", { name: "New routine for Cook" })).toBeDefined();
  });

  test("makes a crew, and there is no routine with nobody to run it", async () => {
    renderApp(new FakeBotloft());
    await screen.findByRole("navigation", { name: "Places" });
    fireEvent.click(button());
    await waitFor(() => expect(item("New routine").disabled).toBe(true));
    fireEvent.click(item("New crew"));
    expect(await screen.findByRole("dialog", { name: "New crew" })).toBeDefined();
  });

  test("the keyboard opens it, walks it and goes back to the button", async () => {
    const { fake } = world();
    renderApp(fake);
    await crewOpened("Ops");
    expect(button().getAttribute("aria-haspopup")).toBe("menu");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(button(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("New agent"));
    fireEvent.keyDown(item("New agent"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("New crew"));
    fireEvent.keyDown(item("New crew"), { key: "Escape" });
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});

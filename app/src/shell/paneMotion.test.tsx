import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { crewOpened, openBot, rail, renderApp } from "../test/app";

afterEach(cleanup);

/** The pane the workspace shows, with the motion it came in with. */
const pane = () => screen.getByRole("main").lastElementChild as HTMLElement;

describe("moving between places", () => {
  test("from one agent to another only fades; a crew or a page rises", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    fake.addBot(ops.id, "Scout");
    fake.addBot(ops.id, "Writer");
    renderApp(fake);
    await crewOpened("Ops");
    expect(pane().className).toContain("pane-rise");

    openBot("Scout");
    expect(pane().className).toContain("pane-rise");
    openBot("Writer");
    expect(pane().className).toContain("pane-fade");

    fireEvent.click(within(rail()).getByRole("button", { name: "Routines" }));
    expect(pane().className).toContain("pane-rise");
  });
});

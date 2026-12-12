import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { rail, renderApp } from "../test/app";
import { broken, unknownMethod } from "../test/loads";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function ops() {
  const fake = new FakeBotloft();
  fake.addBot(fake.addCrew("Ops").id, "Scout");
  return fake;
}

describe("a first read that failed in part (spec 15.1)", () => {
  test("a warning says what shows may be incomplete, and Try again clears it", async () => {
    const fake = ops();
    fake.failNext("routines.list", broken());
    renderApp(fake);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Part of your Botloft could not be loaded")).toBeDefined();
    expect(within(alert).getByText(/may be incomplete/)).toBeDefined();
    expect(alert.querySelector("details")?.textContent).toContain("routines.list: disk full");

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(fake.calls.filter((call) => call.method === "routines.list")).toHaveLength(2);
    // What was on screen stayed.
    expect(rail()).toBeDefined();
  });

  test("a Botloft without the part shows no warning", async () => {
    const fake = ops();
    fake.failNext("questions.list", unknownMethod("questions.list"));
    renderApp(fake);
    await screen.findByRole("region", { name: "Home" });
    expect(screen.queryByText("Part of your Botloft could not be loaded")).toBeNull();
  });

  test("when the crews cannot be read, Try again reads them, the raw text under Details", async () => {
    const fake = ops();
    fake.failNext("crews.list", broken());
    renderApp(fake);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not load your crews")).toBeDefined();
    expect(alert.querySelector("details")?.textContent).toContain("disk full");

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await screen.findByRole("region", { name: "Home" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

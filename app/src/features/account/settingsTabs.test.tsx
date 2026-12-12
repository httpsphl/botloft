import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, rail, renderApp } from "../../test/app";

afterEach(() => {
  cleanup();
  resetPrefs();
});

describe("the column of Settings parts", () => {
  test("the arrows, Home and End walk it, and Tab stops only on the open part", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(within(rail()).getByRole("button", { name: "Settings" }));
    const page = await screen.findByRole("region", { name: "Settings" });
    const tab = (name: string) => within(page).getByRole("tab", { name });
    const stops = () =>
      within(page)
        .getAllByRole("tab")
        .filter((each) => each.tabIndex === 0)
        .map((each) => each.textContent);
    expect(stops()).toEqual(["General"]);

    const list = within(page).getByRole("tablist");
    tab("General").focus();
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    expect(document.activeElement).toBe(tab("Appearance"));
    expect(tab("Appearance").getAttribute("aria-selected")).toBe("true");
    expect(stops()).toEqual(["Appearance"]);

    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    expect(document.activeElement).toBe(tab("About"));
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    expect(document.activeElement).toBe(tab("General"));
    fireEvent.keyDown(list, { key: "End" });
    expect(tab("About").getAttribute("aria-selected")).toBe("true");
    // Left and right are not its arrows: it stands up.
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(tab("About"));
  });
});

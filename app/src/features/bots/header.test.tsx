// The agent's header: one Panels button with the list of places (spec 15.1).
// Its written notice is in headerNotice.test.tsx.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { prefs, resetPrefs } from "../../shell/prefs";
import { closePanel, openPanel, panelsButton } from "../../test/app";
import {
  crew,
  draw,
  makeFiles,
  menu,
  openScout,
  PLACES,
  rows,
  showing,
  withNote,
} from "../../test/header";

beforeEach(() => {
  localStorage.clear();
  // Panels open by themselves otherwise, and a panel that is open has no notice.
  prefs.followBot.set(false);
});
afterEach(() => {
  cleanup();
  resetPrefs();
});

describe("the Panels list", () => {
  test("names the eight places in order, none marked, with nothing to close", async () => {
    const { fake } = crew();
    await openScout(fake);
    showing("Panels");
    fireEvent.click(panelsButton());
    expect(rows().map((row) => row.textContent)).toEqual(PLACES);
    for (const row of rows()) {
      expect(row.getAttribute("aria-checked")).toBe("false");
    }
    expect(within(menu()).queryByRole("menuitem", { name: "Close the panel" })).toBeNull();
  });

  test("choosing a place opens it, marks it, names the button and gives the focus back", async () => {
    const { fake } = crew();
    await openScout(fake);
    openPanel("Files");
    expect(await screen.findByRole("complementary", { name: "Files from Scout" })).toBeDefined();
    showing("Panels, showing Files");
    expect(document.activeElement).toBe(panelsButton());
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    fireEvent.click(panelsButton());
    const checked = rows().filter((row) => row.getAttribute("aria-checked") === "true");
    expect(checked.map((row) => row.textContent)).toEqual(["Files"]);
    expect(within(menu()).getByRole("menuitem", { name: "Close the panel" })).toBeDefined();
  });

  test("the button's word stays Panels with a panel open, its hint names the panel", async () => {
    const { fake } = crew();
    await openScout(fake);
    expect(panelsButton().textContent).toBe("Panels");
    openPanel("Files");
    expect(panelsButton().textContent).toBe("Panels");
    // Name and tooltip alike.
    expect(panelsButton().getAttribute("aria-label")).toBe("Panels, showing Files");
    expect(panelsButton().getAttribute("title")).toBe("Panels, showing Files");
    closePanel();
    expect(panelsButton().textContent).toBe("Panels");
    expect(panelsButton().getAttribute("title")).toBe("Panels");
  });

  test("Close the panel closes it and the button is named Panels again", async () => {
    const { fake } = crew();
    await openScout(fake);
    openPanel("Details");
    showing("Panels, showing Details");
    expect(screen.getByRole("complementary", { name: "About Scout" })).toBeDefined();
    closePanel();
    showing("Panels");
    expect(screen.queryByRole("complementary", { name: "About Scout" })).toBeNull();
    expect(document.activeElement).toBe(panelsButton());
  });

  test("choosing the place already open keeps it open", async () => {
    const { fake } = crew();
    await openScout(fake);
    openPanel("Details");
    openPanel("Details");
    showing("Panels, showing Details");
    expect(screen.getByRole("complementary", { name: "About Scout" })).toBeDefined();
    expect(document.activeElement).toBe(panelsButton());
  });

  test("choosing another place takes the first one's place", async () => {
    const { fake } = crew();
    await openScout(fake);
    openPanel("Details");
    openPanel("Overview");
    showing("Panels, showing Overview");
    expect(screen.queryByRole("complementary", { name: "About Scout" })).toBeNull();
  });

  test("Terminal and Desktop open from the list", async () => {
    const { fake } = crew();
    await openScout(fake);
    openPanel("Terminal");
    showing("Panels, showing Terminal");
    fireEvent.click(panelsButton());
    expect(
      rows()
        .find((row) => row.textContent === "Terminal")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(rows()[0] as HTMLElement);

    openPanel("Desktop");
    showing("Panels, showing Desktop");
    fireEvent.click(panelsButton());
    expect(
      rows()
        .find((row) => row.textContent === "Desktop")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  test("ArrowDown on the button of the open list focuses the first place", async () => {
    const { fake } = crew();
    await openScout(fake);
    fireEvent.click(panelsButton());
    fireEvent.keyDown(panelsButton(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Overview" }));
  });

  test("Escape with the focus on a place closes the list and focuses the button", async () => {
    const { fake } = crew();
    await openScout(fake);
    fireEvent.click(panelsButton());
    const row = screen.getByRole("menuitemradio", { name: "Files" });
    row.focus();
    fireEvent.keyDown(row, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(panelsButton());
  });
});

describe("the notes in the list", () => {
  test("a note follows the name of the place that has something", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://github.com/login", "Sign in");
    fake.browser.ask(scout.id, "Sign in to GitHub");
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    draw(fake, scout.id);
    await screen.findByRole("button", { name: "Needs you in the browser" });
    fireEvent.click(panelsButton());
    expect(
      screen.getByRole("menuitemradio", { name: withNote("Browser", "needs you") }),
    ).toBeDefined();
    expect(
      screen.getByRole("menuitemradio", { name: withNote("Screens", "drawing now") }),
    ).toBeDefined();
    expect(
      screen.getByRole("menuitemradio", { name: withNote("Files", "1 new file") }),
    ).toBeDefined();
    expect(screen.getByRole("menuitemradio", { name: "Details" })).toBeDefined();
  });

  test("the browser in use is noted as in use", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://example.com/", "Example");
    await openScout(fake);
    fireEvent.click(panelsButton());
    expect(
      screen.getByRole("menuitemradio", { name: withNote("Browser", "in use") }),
    ).toBeDefined();
  });
});

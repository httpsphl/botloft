// The one written notice under the agent's name, and the dot or count on
// the Panels button (spec 15.1).

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { prefs, resetPrefs } from "../../shell/prefs";
import { closePanel, openPanel, panelsButton } from "../../test/app";
import {
  crew,
  draw,
  makeFiles,
  notice,
  openScout,
  showing,
  visibleNotices,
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

describe("the written notice", () => {
  test("a request for a hand says so, with its title", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://github.com/login", "Sign in");
    fake.browser.ask(scout.id, "Sign in to GitHub");
    await openScout(fake);
    const button = await screen.findByRole("button", { name: "Needs you in the browser" });
    expect(button.textContent).toBe("Needs you in the browser");
    expect(button.getAttribute("title")).toBe("Scout needs you in the browser");
    // One browser signal, not two.
    expect(notice("Using the browser")).toBeNull();
  });

  test("a screen being drawn says so, with its title", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    draw(fake, scout.id);
    const button = await screen.findByRole("button", { name: "Drawing a screen" });
    expect(button.textContent).toBe("Drawing a screen");
    expect(button.getAttribute("title")).toBe("Scout is drawing a screen");
  });

  test("the browser in use says so, with its title", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    act(() => {
      fake.browser.open(scout.id, "https://example.com/", "Example");
    });
    const button = await screen.findByRole("button", { name: "Using the browser" });
    expect(button.textContent).toBe("Using the browser");
    expect(button.getAttribute("title")).toBe("Scout is using the browser");
  });

  test("new files say how many, with no title", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    const one = await screen.findByRole("button", { name: "1 new file" });
    expect(one.textContent).toBe("1 new file");
    expect(one.getAttribute("title")).toBeNull();
    await makeFiles(fake, scout.id, "b.txt");
    expect(await screen.findByRole("button", { name: "2 new files" })).toBeDefined();
    expect(notice("1 new file")).toBeNull();
  });

  test("only one shows, by priority: help, drawing, browsing, new files", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://github.com/login", "Sign in");
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    await screen.findByRole("button", { name: "Using the browser" });
    // Browsing over new files.
    expect(visibleNotices()).toEqual(["Using the browser"]);

    draw(fake, scout.id);
    await screen.findByRole("button", { name: "Drawing a screen" });
    expect(visibleNotices()).toEqual(["Drawing a screen"]);

    act(() => {
      fake.browser.ask(scout.id, "Sign in");
    });
    await screen.findByRole("button", { name: "Needs you in the browser" });
    expect(visibleNotices()).toEqual(["Needs you in the browser"]);

    // The hand given, drawing leads again; the browser still in use waits.
    act(() => {
      fake.browser.helped(scout.id);
    });
    await screen.findByRole("button", { name: "Drawing a screen" });
    expect(visibleNotices()).toEqual(["Drawing a screen"]);
  });

  test("with nothing browsing, new files show once the browser is closed", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://example.com/", "Example");
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    await screen.findByRole("button", { name: "Using the browser" });
    act(() => {
      fake.browser.close(scout.id);
    });
    await screen.findByRole("button", { name: "1 new file" });
    expect(visibleNotices()).toEqual(["1 new file"]);
  });

  test("a panel that is open shows no notice and no note for itself", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://github.com/login", "Sign in");
    fake.browser.ask(scout.id, "Sign in to GitHub");
    await openScout(fake);
    await screen.findByRole("button", { name: "Needs you in the browser" });
    openPanel("Browser");
    showing("Panels, showing Browser");
    expect(visibleNotices()).toEqual([]);
    fireEvent.click(panelsButton());
    expect(screen.getByRole("menuitemradio", { name: "Browser" })).toBeDefined();
  });

  test("the files panel open silences the count, and closing it brings nothing back", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    await screen.findByRole("button", { name: "1 new file" });
    openPanel("Files");
    expect(notice("1 new file")).toBeNull();
    fireEvent.click(panelsButton());
    expect(screen.getByRole("menuitemradio", { name: "Files" })).toBeDefined();
  });

  test("leaving the files for any other panel marks them seen", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    openPanel("Files");
    await makeFiles(fake, scout.id, "a.txt");
    // The files panel is open: it shows them itself.
    expect(notice("1 new file")).toBeNull();
    openPanel("Details");
    showing("Panels, showing Details");
    expect(notice("1 new file")).toBeNull();
    closePanel();
    showing("Panels");
    expect(notice("1 new file")).toBeNull();
    expect(visibleNotices()).toEqual([]);
  });

  test("one click opens the panel and moves the focus to the Panels button", async () => {
    const { fake, scout } = crew();
    fake.browser.open(scout.id, "https://github.com/login", "Sign in");
    fake.browser.ask(scout.id, "Sign in to GitHub");
    await openScout(fake);
    fireEvent.click(await screen.findByRole("button", { name: "Needs you in the browser" }));
    showing("Panels, showing Browser");
    expect(screen.getByRole("complementary", { name: "Scout's browser" })).toBeDefined();
    expect(document.activeElement).toBe(panelsButton());
    expect(notice("Needs you in the browser")).toBeNull();
  });

  test("the new files notice opens the files", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    await makeFiles(fake, scout.id, "a.txt");
    fireEvent.click(await screen.findByRole("button", { name: "1 new file" }));
    showing("Panels, showing Files");
    expect(screen.getByRole("complementary", { name: "Files from Scout" })).toBeDefined();
    expect(document.activeElement).toBe(panelsButton());
  });

  test("the Panels button carries a dot while there is a notice, and adds nothing to its name", async () => {
    const { fake, scout } = crew();
    await openScout(fake);
    expect(document.querySelector("[data-panels] .live-dot")).toBeNull();
    draw(fake, scout.id);
    await screen.findByRole("button", { name: "Drawing a screen" });
    const dot = document.querySelector("[data-panels] .live-dot");
    expect(dot?.getAttribute("aria-hidden")).toBe("true");
    showing("Panels");
  });
});

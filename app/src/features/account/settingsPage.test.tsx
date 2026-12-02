import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { resetPrefs } from "../../shell/prefs";
import { crewOpened, rail, renderApp } from "../../test/app";

afterEach(() => {
  cleanup();
  resetPrefs();
});

async function openSettings() {
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  return screen.getByRole("region", { name: "Settings" });
}

describe("the page of settings", () => {
  test("has its parts in groups, and the account is not in History and copies", async () => {
    renderApp();
    const page = await openSettings();
    for (const group of ["App", "Agents", "Safety and data", "Account"]) {
      expect(within(page).getByText(group, { selector: "p" })).toBeDefined();
    }
    const tabs = within(page)
      .getAllByRole("tab")
      .map((tab) => tab.textContent);
    expect(tabs).toEqual([
      "General",
      "Appearance",
      "Notifications",
      "Agents",
      "The Maker",
      "Tools",
      "Logins",
      "Skills",
      "Plugins",
      "Agents' keys",
      "Permissions",
      "Pasted keys",
      "Usage and costs",
      "History and copies",
      "Archived",
      "Account and phone",
      "Server and devices",
      "About",
    ]);

    fireEvent.click(within(page).getByRole("tab", { name: "History and copies" }));
    expect(within(page).queryByLabelText("Your e-mail")).toBeNull();
    expect(await within(page).findByText("Copies in the cloud need your account.")).toBeDefined();
    fireEvent.click(within(page).getByRole("button", { name: "Go to Account and phone" }));
    expect(await within(page).findByLabelText("Your e-mail")).toBeDefined();
    expect(
      within(page).getByRole("tab", { name: "Account and phone" }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  test("a search finds a setting by its name and takes the owner to its page", async () => {
    renderApp();
    const page = await openSettings();
    const box = within(page).getByRole("searchbox", { name: "Search settings" });
    fireEvent.change(box, { target: { value: "THEME" } });
    const results = within(page).getByRole("list", { name: "Search settings" });
    expect(results.textContent).toContain("In Appearance");
    fireEvent.click(within(results).getByRole("button", { name: /Theme/ }));
    expect(
      within(page).getByRole("tab", { name: "Appearance" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect((box as HTMLInputElement).value).toBe("");

    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(within(page).getByText('Nothing in Settings matches "zzzz".')).toBeDefined();

    // What used to hide in General is found too (spec 15.1).
    fireEvent.change(box, { target: { value: "keep the chats" } });
    expect(within(page).getByRole("list", { name: "Search settings" }).textContent).toContain(
      "In History and copies",
    );
  });

  test("has its own door: the gear on the rail and Ctrl+,, without the list beside it", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(await screen.findByRole("region", { name: "Settings" })).toBeDefined();
    const slot = screen
      .getByRole("navigation", { name: "Crews", hidden: true })
      .closest(".sidebar-slot") as HTMLElement;
    expect(slot.dataset.open).toBe("false");

    fireEvent.click(within(rail()).getByRole("button", { name: "Home" }));
    expect(slot.dataset.open).toBe("true");
    fireEvent.click(within(rail()).getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("region", { name: "Settings" })).toBeDefined();
  });

  test("opens before the first crew too, where a copy can be brought back", async () => {
    renderApp(new FakeBotloft());
    const page = await openSettings();
    expect(within(page).getByRole("tab", { name: "History and copies" })).toBeDefined();
  });
});

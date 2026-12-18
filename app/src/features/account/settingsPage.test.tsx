import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { setFakeCloudKey } from "../../lib/fakeCloud";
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
    // A computer of the account without its key yet (spec 47.4).
    const fake = new FakeBotloft();
    setFakeCloudKey(fake, "missing");
    renderApp(fake);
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
      "Disk space",
      "Archived",
      "Account",
      "Phone",
      "Server and devices",
      "Support",
      "About",
    ]);

    fireEvent.click(within(page).getByRole("tab", { name: "History and copies" }));
    expect(within(page).queryByLabelText("Recovery code")).toBeNull();
    expect(
      await within(page).findByText(/This computer does not have the key of your copies yet/),
    ).toBeDefined();
    fireEvent.click(within(page).getByRole("button", { name: "Go to Account" }));
    expect(await within(page).findByLabelText("Recovery code")).toBeDefined();
    expect(within(page).getByRole("tab", { name: "Account" }).getAttribute("aria-selected")).toBe(
      "true",
    );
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

  test("Disk space shows what Botloft takes and leads to how long the chats stay", async () => {
    renderApp();
    const page = await openSettings();
    fireEvent.click(within(page).getByRole("tab", { name: "Disk space" }));
    expect(await within(page).findByText(/^Botloft takes .+\.$/)).toBeDefined();
    fireEvent.click(within(page).getByRole("button", { name: "Choose in History and copies" }));
    expect(
      within(page).getByRole("tab", { name: "History and copies" }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  test("opens before the first crew too, where a copy can be brought back", async () => {
    renderApp(new FakeBotloft());
    const page = await openSettings();
    expect(within(page).getByRole("tab", { name: "History and copies" })).toBeDefined();
  });
});

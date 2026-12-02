// Rendering the whole app against FakeBotloft and FakeHost for tests.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../App";
import type { Client } from "../lib/client";
import { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";

export function renderApp(fake = new FakeBotloft(), host = new FakeHost()) {
  render(<App host={host} connect={() => fake as Client} />);
  return { fake, host };
}

/** The crews sidebar. */
export const sidebar = () => screen.getByRole("navigation", { name: "Crews" });
/** The icons at the far left (shell/Rail.tsx). */
export const rail = () => screen.getByRole("navigation", { name: "Places" });

/**
 * Opens the crew from the list, as the owner would: the app opens on its
 * home (spec 15.1). A crew already open stays.
 */
export async function crewOpened(name: string) {
  const open = screen.queryByRole("heading", { level: 1, name });
  if (open) {
    return open;
  }
  // In the list or on the home's card, in any language.
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [crew] = await screen.findAllByRole("button", { name: new RegExp(`^${escaped}`) });
  if (crew) {
    fireEvent.click(crew);
  }
  return screen.findByRole("heading", { level: 1, name });
}

/**
 * Opens an agent from the list. Settings takes the whole window, so from
 * there the owner goes Home on the rail first, which brings the list back.
 */
export function openBot(name: string) {
  if (screen.queryByRole("region", { name: "Settings" })) {
    fireEvent.click(within(rail()).getByRole("button", { name: "Home" }));
  }
  fireEvent.click(within(sidebar()).getByRole("button", { name: new RegExp(name) }));
}

/**
 * From the open agent's details, one of its rows that lead to Settings
 * ("Your desktop", "Keys"...); returns the Settings page it opens.
 */
export async function settingsFromDetails(bot: string, row: RegExp) {
  fireEvent.click(screen.getByRole("button", { name: /^Show details/ }));
  const details = screen.getByRole("complementary", { name: `About ${bot}` });
  fireEvent.click(await within(details).findByRole("button", { name: row }));
  return screen.findByRole("region", { name: "Settings" });
}

export function openTab(name: string | RegExp) {
  fireEvent.click(screen.getByRole("tab", { name }));
}

/**
 * Opens "New crew" and takes the empty crew in the template step (spec 29.1),
 * so the form is there. Returns the dialog.
 */
export async function openNewCrewForm() {
  fireEvent.click(screen.getByRole("button", { name: "New crew" }));
  const chooser = await screen.findByRole("dialog", { name: "Start from a template" });
  fireEvent.click(within(chooser).getByRole("button", { name: /Start with an empty crew/ }));
  return screen.getByRole("dialog", { name: "New crew" });
}

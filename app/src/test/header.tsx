// Shared set-up of the agent header's tests (features/bots/header*.test.tsx).

import { act, screen, within } from "@testing-library/react";
import { expect } from "vitest";
import { FakeBotloft } from "../lib/fake";
import type { BotId } from "../lib/protocol.gen";
import { crewOpened, openBot, panelsButton, renderApp } from "./app";

export const PLACES = [
  "Overview",
  "Details",
  "Files",
  "Documents",
  "Screens",
  "Browser",
  "Terminal",
  "Desktop",
];

/** A crew "Ops" with @scout, idle. */
export function crew() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  return { fake, scout };
}

export async function openScout(fake: FakeBotloft) {
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
}

/** The bot works, makes files and stops: the list is read once more. */
export async function makeFiles(fake: FakeBotloft, botId: BotId, ...names: string[]) {
  act(() => {
    fake.setBotState(botId, "busy");
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  act(() => {
    for (const name of names) {
      fake.files.add(botId, name, { text: "x", at: Date.now() });
    }
    fake.setBotState(botId, "idle");
  });
}

export const draw = (fake: FakeBotloft, botId: BotId) =>
  act(() => {
    fake.screens.draft(botId, "C:\\Work\\a.html", "<p>");
  });

export const menu = () => screen.getByRole("menu");
export const rows = () => within(menu()).getAllByRole("menuitemradio");
/** The Panels button's name and its hint are the same words. */
export const showing = (name: string) => {
  expect(panelsButton().getAttribute("aria-label")).toBe(name);
  expect(panelsButton().getAttribute("title")).toBe(name);
};
export const notice = (name: string) => screen.queryByRole("button", { name });

const NOTICES = [
  "Needs you in the browser",
  "Drawing a screen",
  "Using the browser",
  "1 new file",
  "2 new files",
];
/** The written notices on screen now, in the order of NOTICES. */
export const visibleNotices = () => NOTICES.filter((name) => notice(name));

/**
 * A row's name with its note: "Files, 2 new files". The hidden comma's space
 * is dropped by the name computation in jsdom (browsers keep it), so both
 * "Files, 2" and "Files,2" count.
 */
export const withNote = (name: string, note: string) => new RegExp(`^${name},\\s?${note}$`);

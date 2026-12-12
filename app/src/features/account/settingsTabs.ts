// The keyboard on the column of Settings parts (spec 15.1), the tablist
// pattern of ui/Tabs.tsx standing up: Up and Down move along it (wrapping),
// Home and End jump to its ends, and the part opens as the keyboard goes.

import type { KeyboardEvent } from "react";
import { tabStep } from "../../ui/Tabs";
import type { Page } from "./settingsIndex";

export function settingsTabKeys(
  event: KeyboardEvent<HTMLElement>,
  pages: Page[],
  open: (page: Page) => void,
): void {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const to = tabStep(
    event.key,
    tabs.indexOf(document.activeElement as HTMLElement),
    tabs.length,
    true,
  );
  const next = pages[to];
  if (next === undefined) {
    return;
  }
  event.preventDefault();
  open(next);
  tabs[to]?.focus();
}

/**
 * The parts shown, in the column's order, and the one Tab stops on: the
 * open one, else the first.
 */
export function settingsTabs(
  groups: { pages: { id: Page }[] }[],
  page: Page,
): { pages: Page[]; stop: Page | undefined } {
  const pages = groups.flatMap((group) => group.pages.map((each) => each.id));
  return { pages, stop: pages.includes(page) ? page : pages[0] };
}

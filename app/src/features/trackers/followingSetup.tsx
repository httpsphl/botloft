// Shared setup for the Following tab tests (not a test itself).

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { SeededTracker } from "../../lib/fakeTrackers";
import { renderApp } from "../../test/app";

export const HOUR = 3_600_000;

/** Every test file that renders the app cleans up after itself. */
export function cleanAfterEach() {
  afterEach(cleanup);
}

/** A crew with Scout, the main assistant Ana and, in her own place, Leo. */
export async function setup(seed?: (fake: FakeBotloft, botId: string) => void) {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Site");
  fake.addBot(crew.id, "Scout");
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  seed?.(fake, ana.id);
  renderApp(fake);
  return { fake, ana };
}

export const base = (
  botId: string,
  title: string,
  more: Partial<SeededTracker> = {},
): SeededTracker => ({
  botId,
  title,
  kind: "watch",
  check: `Look at ${title}`,
  schedule: { kind: "interval", minutes: 60 },
  ...more,
});

/** Four open ones and a done goal, out of order. */
export function five(fake: FakeBotloft, botId: string) {
  const now = Date.now();
  fake.trackers.add(base(botId, "Pool spot", { state: "paused", status: "Full until May" }));
  fake.trackers.add(
    base(botId, "Trip money", {
      kind: "goal",
      state: "done",
      updates: [{ text: "Reached R$ 3,000", level: "done" }],
    }),
  );
  fake.trackers.add(base(botId, "Parcel", { status: "On the way", changedAt: now - 2 * HOUR }));
  fake.trackers.add(base(botId, "Passport deadline"));
  fake.trackers.add(
    base(botId, "Coffee machine", {
      status: "Dropped to R$ 890",
      attention: true,
      category: "Shopping",
      changedAt: now - 5 * 60_000,
      checkedAt: now - 5 * 60_000,
      updates: [
        { text: "Price is R$ 950", level: "change" },
        { text: "Dropped to R$ 890", note: "The shop's own page", level: "attention" },
      ],
    }),
  );
}

export async function open(name: string) {
  const list = await screen.findByRole("navigation", { name: "Crews" });
  fireEvent.click(await within(list).findByRole("button", { name: new RegExp(`^${name}`) }));
  await screen.findByRole("heading", { level: 1, name });
}

/** Ana's page on the Following tab. */
export async function following(seed?: (fake: FakeBotloft, botId: string) => void) {
  const made = await setup(seed);
  await open("Ana");
  fireEvent.click(screen.getByRole("tab", { name: /^Following/ }));
  return made;
}

export const row = (name: RegExp) => screen.getByRole("button", { name });
export const rowBox = (name: RegExp) => row(name).closest("li") as HTMLElement;
export const titled = (fake: FakeBotloft, title: string) =>
  [...fake.trackers.trackers.values()].find((found) => found.title === title);
export const called = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

/** The open row's "What it found" section. */
export const timelineOf = (name: RegExp) =>
  within(rowBox(name)).getByRole("region", { name: "What it found" });

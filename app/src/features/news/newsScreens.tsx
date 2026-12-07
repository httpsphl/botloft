// Shared setup for the News screen tests (not a test itself).

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { NewPost } from "../../lib/fakePosts";
import { renderApp } from "../../test/app";
import { keepDraft } from "../chat/drafts";

/** Every test file that renders the app cleans up, and forgets the drafts and open conversations. */
export function cleanAfterEach() {
  afterEach(() => {
    cleanup();
    for (const id of [ids.ana, ids.leo]) {
      keepDraft(id, "");
    }
    localStorage.clear();
  });
}

export const ids: { ana: string; leo: string } = { ana: "", leo: "" };

/** A crew with Scout, the main assistant Ana and, in her own place, Leo. */
export async function setupApp(
  seed?: (fake: FakeBotloft, ana: string, leo: string) => void | Promise<void>,
) {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Site");
  fake.addBot(crew.id, "Scout");
  const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
  const leo = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
  await fake.call("assistants.setMain", { botId: ana.id });
  ids.ana = ana.id;
  ids.leo = leo.id;
  await seed?.(fake, ana.id, leo.id);
  renderApp(fake);
  return { fake, ana, leo };
}

export const item = (botId: string, title: string, more: Partial<NewPost> = {}): NewPost => ({
  botId,
  title,
  text: `Text of ${title}`,
  ...more,
});

export async function openAgent(name: string) {
  const list = await screen.findByRole("navigation", { name: "Crews" });
  fireEvent.click(await within(list).findByRole("button", { name: new RegExp(`^${name}`) }));
  await screen.findByRole("heading", { level: 1, name });
}

/** Ana's page, on the News tab. */
export async function newsOf(
  name: string,
  seed?: (fake: FakeBotloft, ana: string, leo: string) => void | Promise<void>,
) {
  const made = await setupApp(seed);
  await openAgent(name);
  fireEvent.click(await screen.findByRole("tab", { name: /^News/ }));
  return made;
}

export const called = (fake: FakeBotloft, method: string) =>
  fake.calls.filter((call) => call.method === method);

/** Holds every call to `method` until `release()`, then lets it through. */
export function hold(fake: FakeBotloft, method: string): () => void {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const real = fake.call.bind(fake);
  fake.call = ((name: string, ...params: unknown[]) =>
    name === method
      ? gate.then(() => (real as (...all: unknown[]) => unknown)(name, ...params))
      : (real as (...all: unknown[]) => unknown)(name, ...params)) as typeof fake.call;
  return release;
}

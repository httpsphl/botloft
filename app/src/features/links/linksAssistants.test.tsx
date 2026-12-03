import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { setLocaleChoice } from "../../i18n";
import { FakeBotloft } from "../../lib/fake";
import type { Bot } from "../../lib/protocol.gen";
import { renderApp } from "../../test/app";

afterEach(() => {
  act(() => setLocaleChoice("en"));
  cleanup();
});

/** "Blog" with Writer, and Ana, an assistant with no crew (spec 46). */
async function withAssistant() {
  const fake = new FakeBotloft();
  const blog = fake.addCrew("Blog");
  fake.addBot(blog.id, "Writer", "Writes");
  const ana: Bot = await fake.call("bots.create", {
    name: "Ana",
    role: "Keeps the agenda",
    instructions: "",
  });
  return { fake, blog, ana };
}

async function openLinks() {
  fireEvent.click(await screen.findByRole("button", { name: "Connections" }));
  const page = screen.getByRole("region", { name: "Connections" });
  const map = within(page).getByRole("region", { name: "Map of the crews and their links" });
  return { page, map };
}

describe("assistants on the Connections page", () => {
  test("an assistant is a place of its own, linked by dragging, as one agent", async () => {
    const { fake, blog, ana } = await withAssistant();
    renderApp(fake);
    const { page, map } = await openLinks();
    expect(within(map).getByText("Assistants")).toBeDefined();
    const assistant = within(map).getByRole("button", { name: /^Ana/ });
    expect(within(assistant).getByText("Assistant")).toBeDefined();

    fireEvent.pointerDown(assistant, { button: 0, pointerId: 1 });
    fireEvent.pointerEnter(within(map).getByRole("button", { name: /^Blog/ }));
    fireEvent.pointerUp(window);
    await waitFor(() =>
      expect(fake.links.all()).toMatchObject([
        { from: { kind: "bot", botId: ana.id }, to: { kind: "crew", crewId: blog.id }, talk: true },
      ]),
    );
    const there = await within(page).findByRole("region", { name: "Ana → Blog" });
    // An assistant is one agent: no "every agent of" it.
    expect(within(there).queryByText(/Counts for every agent/)).toBeNull();
    expect(within(there).getByRole("switch", { name: "Talk" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(within(page).queryByText("Agents linked on their own")).toBeNull();
  }, 20_000);

  test("a crew links to an assistant from Link to…", async () => {
    const { fake, blog, ana } = await withAssistant();
    renderApp(fake);
    const { page, map } = await openLinks();
    fireEvent.click(within(map).getByRole("button", { name: /^Blog/ }));
    fireEvent.click(within(page).getByRole("button", { name: "Link to…" }));
    const dialog = screen.getByRole("dialog", { name: "Link Blog to…" });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Ana/ }));
    await waitFor(() =>
      expect(fake.links.all()).toMatchObject([
        { from: { kind: "crew", crewId: blog.id }, to: { kind: "bot", botId: ana.id } },
      ]),
    );
    expect(await within(page).findByText("Blog → Ana")).toBeDefined();
  }, 20_000);
});

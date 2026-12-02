import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { setLocaleChoice } from "../../i18n";
import { FakeBotloft } from "../../lib/fake";
import type { CrewId, LinkEnd } from "../../lib/protocol.gen";
import { crewOpened, renderApp } from "../../test/app";

afterEach(() => {
  act(() => setLocaleChoice("en"));
  cleanup();
});

const crew = (crewId: CrewId): LinkEnd => ({ kind: "crew", crewId });

/** "Ops" with Scout; "Blog" with Writer and Editor. */
function crews() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const blog = fake.addCrew("Blog");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.addBot(blog.id, "Writer", "Writes");
  const editor = fake.addBot(blog.id, "Editor", "Edits");
  return { fake, ops, blog, scout, editor };
}

async function openLinks() {
  fireEvent.click(await screen.findByRole("button", { name: "Connections" }));
  const page = screen.getByRole("region", { name: "Connections" });
  const map = within(page).getByRole("region", { name: "Map of the crews and their links" });
  return { page, map };
}

describe("linking on the Connections page", () => {
  test("dragging a crew onto another links them for talking, keeping its files", async () => {
    const { fake, ops, blog } = crews();
    // Ops already reads Blog's files, without talking.
    fake.links.add(crew(ops.id), crew(blog.id), { read: true });
    renderApp(fake);
    const { page, map } = await openLinks();
    const from = within(map).getByRole("button", { name: /^Ops/ });
    const to = within(map).getByRole("button", { name: /^Blog/ });

    fireEvent.pointerDown(from, { button: 0, pointerId: 1 });
    fireEvent.pointerEnter(to);
    fireEvent.pointerUp(window);
    await waitFor(() =>
      expect(fake.links.all()).toMatchObject([
        { from: crew(ops.id), to: crew(blog.id), talk: true, read: true },
      ]),
    );
    // The line opens.
    expect(await within(page).findByRole("region", { name: "Ops → Blog" })).toBeDefined();

    // A press that does not move chooses the crew.
    fireEvent.pointerDown(from, { button: 0, pointerId: 1 });
    fireEvent.pointerUp(window);
    fireEvent.click(from);
    expect(within(page).getByRole("heading", { name: "Ops" })).toBeDefined();
  }, 20_000);

  test("Link to… links the crew to one agent, and an agent to a whole crew", async () => {
    const { fake, ops, blog, scout, editor } = crews();
    renderApp(fake);
    const { page, map } = await openLinks();
    fireEvent.click(within(map).getByRole("button", { name: /^Ops/ }));

    fireEvent.click(within(page).getByRole("button", { name: "Link to…" }));
    let dialog = screen.getByRole("dialog", { name: "Link Ops to…" });
    fireEvent.change(within(dialog).getByLabelText("Search for a crew or an agent"), {
      target: { value: "edi" },
    });
    expect(within(dialog).queryByRole("button", { name: /^Writer/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Editor/ }));
    await waitFor(() =>
      expect(fake.links.all()).toMatchObject([
        { from: crew(ops.id), to: { kind: "bot", botId: editor.id }, talk: true },
      ]),
    );
    const there = await within(page).findByRole("region", { name: "Ops → Blog" });
    expect(within(there).getByText("Ops → Editor, of Blog")).toBeDefined();

    // One agent of Ops, alone, to the whole of Blog.
    fireEvent.click(within(map).getByRole("button", { name: /^Ops/ }));
    fireEvent.click(within(page).getByRole("button", { name: "Link Scout to…" }));
    dialog = screen.getByRole("dialog", { name: "Link Scout to…" });
    fireEvent.click(within(dialog).getByRole("button", { name: "The whole Blog crew" }));
    await waitFor(() => expect(fake.links.all()).toHaveLength(2));
    expect(fake.links.all()[1]).toMatchObject({
      from: { kind: "bot", botId: scout.id },
      to: crew(blog.id),
      talk: true,
    });
  }, 20_000);

  test("the crew's menu opens the page on it", async () => {
    const { fake } = crews();
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "More crew actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Connections…" }));
    const page = screen.getByRole("region", { name: "Connections" });
    expect(await within(page).findByRole("heading", { name: "Ops" })).toBeDefined();
  }, 20_000);
});

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { setLocaleChoice } from "../../i18n";
import { FakeBotloft } from "../../lib/fake";
import type { CrewId, LinkEnd } from "../../lib/protocol.gen";
import { renderApp } from "../../test/app";

afterEach(() => {
  act(() => setLocaleChoice("en"));
  cleanup();
});

const DAY = 86_400_000;
const crew = (crewId: CrewId): LinkEnd => ({ kind: "crew", crewId });

/** "Ops" with Scout; "Blog" with Writer and Editor; "Finance" with Bookkeeper. */
function crews() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const blog = fake.addCrew("Blog");
  const finance = fake.addCrew("Finance");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.addBot(blog.id, "Writer", "Writes");
  fake.addBot(blog.id, "Editor", "Edits");
  fake.addBot(finance.id, "Bookkeeper", "Keeps the receipts");
  return { fake, ops, blog, finance, scout };
}

/** The Connections page, from the rail. */
async function openLinks() {
  fireEvent.click(await screen.findByRole("button", { name: "Connections" }));
  return screen.getByRole("region", { name: "Connections" });
}

const lineBetween = (page: HTMLElement) =>
  within(page).findByRole("button", { name: /^Links between (Ops and Blog|Blog and Ops)$/ });

describe("the Connections page", () => {
  test("shows each crew, who talks to whom and since when", async () => {
    const { fake, ops, blog } = crews();
    fake.links.add(crew(ops.id), crew(blog.id), { talk: true }, 3 * DAY);
    renderApp(fake);
    const page = await openLinks();

    const map = within(page).getByRole("region", { name: "Map of the crews and their links" });
    for (const name of [/^Ops/, /^Blog/, /^Finance/]) {
      expect(within(map).getByRole("button", { name })).toBeDefined();
    }
    expect(within(map).getByText("2 agents")).toBeDefined();
    expect(await lineBetween(page)).toBeDefined();
    // Every link beside the map, with what it lets through.
    expect(within(page).getByText("All links (1)")).toBeDefined();
    expect(within(page).getByText("Ops → Blog")).toBeDefined();
    expect(within(page).getByText(/^Talk · since /)).toBeDefined();
  }, 20_000);

  test("a line shows both ways, and its switches change the link", async () => {
    const { fake, ops, blog } = crews();
    fake.links.add(crew(ops.id), crew(blog.id), { talk: true }, 3 * DAY);
    renderApp(fake);
    const page = await openLinks();
    fireEvent.click(await lineBetween(page));

    const there = within(page).getByRole("region", { name: "Ops → Blog" });
    expect(within(there).getByText(/Counts for every agent of Ops/)).toBeDefined();
    const talk = within(there).getByRole("switch", { name: "Talk" });
    expect(talk.getAttribute("aria-checked")).toBe("true");
    // Changing the files reads them too.
    fireEvent.click(within(there).getByRole("switch", { name: "Change the files" }));
    await waitFor(() => expect(fake.links.all()[0]).toMatchObject({ read: true, edit: true }));
    expect(
      within(there).getByRole("switch", { name: "Read the files" }).getAttribute("aria-checked"),
    ).toBe("true");

    // The other way does not talk yet, but answers.
    const back = within(page).getByRole("region", { name: "Blog → Ops" });
    expect(within(back).getByText(/Even so, Blog answers the agents of Ops/)).toBeDefined();
    fireEvent.click(within(back).getByRole("switch", { name: "Talk" }));
    await waitFor(() => expect(fake.links.all()).toHaveLength(2));

    // Unlink takes both ways away.
    fireEvent.click(within(page).getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(fake.links.all()).toEqual([]));
    expect(await within(page).findByText(/No crew talks to another yet/)).toBeDefined();
  }, 20_000);

  test("a crew is linked to another with Link to…", async () => {
    const { fake, ops, finance } = crews();
    renderApp(fake);
    const page = await openLinks();
    fireEvent.click(within(page).getByRole("button", { name: /^Finance/ }));
    expect(within(page).getByRole("heading", { name: "Finance" })).toBeDefined();
    expect(within(page).getAllByText("Nobody yet.")).toHaveLength(2);

    fireEvent.click(within(page).getByRole("button", { name: "Link to…" }));
    const dialog = screen.getByRole("dialog", { name: "Link Finance to…" });
    fireEvent.click(within(dialog).getByRole("button", { name: "The whole Ops crew" }));
    await waitFor(() =>
      expect(fake.links.all()).toMatchObject([
        { from: crew(finance.id), to: crew(ops.id), talk: true, read: false },
      ]),
    );
    // The new line opens.
    expect(await within(page).findByRole("region", { name: "Finance → Ops" })).toBeDefined();
  }, 20_000);

  test("an agent's own link shows on its crew's line and can be taken away", async () => {
    const { fake, blog, scout } = crews();
    fake.links.add({ kind: "bot", botId: scout.id }, crew(blog.id), { talk: true }, DAY);
    renderApp(fake);
    const page = await openLinks();
    const line = await lineBetween(page);
    expect(within(line).getByText("1 agent")).toBeDefined();
    fireEvent.click(line);

    const there = within(page).getByRole("region", { name: "Ops → Blog" });
    expect(within(there).getByText("Agents linked on their own")).toBeDefined();
    // The crew itself is not linked: its switches are off.
    expect(within(there).getByRole("switch", { name: "Talk" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    fireEvent.click(
      within(there).getByRole("button", { name: "Remove the link of Scout, of Ops → Blog" }),
    );
    await waitFor(() => expect(fake.links.all()).toEqual([]));
  }, 20_000);

  test("speaks the owner's language", async () => {
    const { fake, ops, blog } = crews();
    fake.links.add(crew(ops.id), crew(blog.id), { talk: true, read: true }, DAY);
    act(() => setLocaleChoice("pt-BR"));
    renderApp(fake);
    fireEvent.click(await screen.findByRole("button", { name: "Conexões" }));
    const page = screen.getByRole("region", { name: "Conexões" });
    expect(await within(page).findByText("Todas as ligações (1)")).toBeDefined();
    expect(within(page).getByText(/^Conversar · Ler os arquivos · desde /)).toBeDefined();
  }, 20_000);
});

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A crew "Site" with its chief and a Writer; the app open on the Writer. */
async function withWriter() {
  const fake = new FakeBotloft();
  const crew = await fake.call("crews.create", {
    name: "Site",
    lead: { name: "Chief", role: "Leads the crew", instructions: "Build the site" },
  });
  const writer = fake.addBot(crew.id, "Writer");
  renderApp(fake);
  const list = await screen.findByRole("navigation", { name: "Crews" });
  fireEvent.click(within(list).getByRole("button", { name: /^Writer/ }));
  await screen.findByRole("heading", { level: 1, name: "Writer" });
  return { fake, crew, writer };
}

/** "Move to…" from the open agent's menu; returns the dialog. */
function moveDialog(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Move to…" }));
  return screen.getByRole("dialog", { name: `Move ${name}` });
}

describe("moving an agent (spec 46.8)", () => {
  test("to the assistants and back, with its chat open all along", async () => {
    const { fake, crew, writer } = await withWriter();
    let dialog = moveDialog("Writer");
    expect(dialog.textContent).toContain("starts a new conversation");
    // The assistants come first, already chosen.
    const choices = within(dialog).getAllByRole("button", { pressed: true });
    expect(choices[0]?.textContent).toContain("Assistants");
    fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

    await waitFor(() => expect(fake.crews.get(fake.bot(writer.id).crewId)?.system).toBe("solo"));
    expect(screen.getByRole("heading", { level: 1, name: "Writer" })).toBeTruthy();
    const crumb = screen
      .getAllByRole("button", { name: "Assistants" })
      .find((button) => !sidebar().contains(button));
    expect(crumb).toBeTruthy();

    dialog = moveDialog("Writer");
    fireEvent.click(within(dialog).getByRole("button", { name: /Site/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(fake.bot(writer.id).crewId).toBe(crew.id));
    expect(screen.getByRole("heading", { level: 1, name: "Writer" })).toBeTruthy();
    expect([...fake.crews.values()].some((each) => each.system === "solo")).toBe(false);
  });

  test("says when the crew is left without its chief", async () => {
    await withWriter();
    fireEvent.click(within(sidebar()).getByRole("button", { name: /^Chief/ }));
    await screen.findByRole("heading", { level: 1, name: "Chief" });
    const dialog = moveDialog("Chief");
    expect(within(dialog).getByRole("note").textContent).toBe("Site will be left without a chief.");
  });
});

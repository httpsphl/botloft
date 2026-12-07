import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** The list, once the app has opened. */
const list = () => screen.findByRole("navigation", { name: "Crews" });

/** A crew, so the app opens on its home, and one assistant. */
async function withAna() {
  const fake = new FakeBotloft();
  fake.addCrew("Site");
  await fake.call("bots.create", { name: "Ana", role: "Keeps my agenda", instructions: "" });
  renderApp(fake);
  return fake;
}

const crewOf = (fake: FakeBotloft, name: string) => {
  const bot = [...fake.bots.values()].find((each) => each.name === name);
  return fake.crews.get(bot?.crewId ?? "");
};

describe("assistants (spec 46)", () => {
  test("a new assistant from the list joins no crew and sits under the assistants", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Site");
    renderApp(fake);
    fireEvent.click(await within(await list()).findByRole("button", { name: "New assistant" }));
    const dialog = await screen.findByRole("dialog", { name: "New assistant" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.change(within(dialog).getByLabelText("Role"), {
      target: { value: "Keeps my agenda" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create agent" }));

    await screen.findByRole("heading", { level: 1, name: "Ana" });
    expect(crewOf(fake, "Ana")?.system).toBe("solo");
    // The path above the chat says where it sits, and opens the page.
    const crumb = screen
      .getAllByRole("button", { name: "Assistants" })
      .find((button) => !sidebar().contains(button));
    fireEvent.click(crumb as HTMLElement);
    expect(await screen.findByRole("region", { name: "Assistants" })).toBeTruthy();
    // Under the assistants in the list, not in a crew.
    expect(within(sidebar()).getByRole("button", { name: /^Ana/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Ana" })).toBeNull();
  });

  test("an assistant has no crew to lead", async () => {
    await withAna();
    fireEvent.click(await within(await list()).findByRole("button", { name: /^Ana/ }));
    await screen.findByRole("heading", { level: 1, name: "Ana" });
    fireEvent.click(screen.getByRole("button", { name: "More agent actions" }));
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Make crew chief" })).toBeNull();
  });

  test("the assistants' page lists them and makes one from a role of the Agency", async () => {
    const fake = await withAna();
    fireEvent.click(await within(await list()).findByRole("button", { name: /^Assistants/ }));
    const page = await screen.findByRole("region", { name: "Assistants" });
    expect(within(page).getByRole("heading", { level: 1, name: "Assistants" })).toBeTruthy();
    // Its card; the invitation to choose a main assistant names it too (spec 49.1).
    expect(within(page).getByRole("button", { name: /^Ana/ })).toBeTruthy();

    const roles = within(page).getByRole("region", { name: "Start from a role in the Agency" });
    fireEvent.click(
      await within(roles).findByRole("button", {
        name: "Add as an assistant: Personal Assistant",
      }),
    );
    expect(await within(roles).findByText("Personal Assistant is your assistant now")).toBeTruthy();
    expect(crewOf(fake, "Personal Assistant")?.system).toBe("solo");
  });

  test("the home shows the assistants after the crews", async () => {
    await withAna();
    const part = await screen.findByRole("region", { name: "Assistants" });
    fireEvent.click(within(part).getByRole("button", { name: /Ana/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ana" })).toBeTruthy();
  });
});

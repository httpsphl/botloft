import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

describe("a crew's color", () => {
  test("the owner picks one in the crew dialog and the crew's initial wears it", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    fake.addBot(crew.id, "Scout");
    renderApp(fake);
    await crewOpened("Ops");
    // Without a color of its own, the crew still shows its initial.
    const before = within(sidebar()).getByTestId("crew-mark");
    expect(before.dataset.mark).toBe("initial");
    expect(before.textContent).toBe("O");

    fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: /^Ops/ }), {
      clientX: 100,
      clientY: 100,
    });
    const menu = screen.getByRole("menu", { name: "Actions for Ops" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit crew" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Color #5EC8FF" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(fake.crew(crew.id).color).toBe("#5EC8FF"));
    const mark = within(sidebar()).getByTestId("crew-mark");
    expect(mark.style.background).toMatch(/#5ec8ff|rgb\(94, 200, 255\)/i);
  });
});

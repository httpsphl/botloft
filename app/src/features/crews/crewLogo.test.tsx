import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openNewCrewForm, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A one-pixel PNG, as a file the owner picks. */
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);
const pngFile = () => new File([PNG], "logo.png", { type: "image/png" });

async function editDialog(crew: string) {
  fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: new RegExp(`^${crew}`) }), {
    clientX: 100,
    clientY: 100,
  });
  const menu = screen.getByRole("menu", { name: `Actions for ${crew}` });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit crew" }));
  return screen.findByRole("dialog", { name: "Edit crew" });
}

function pick(dialog: HTMLElement, file: File) {
  fireEvent.change(within(dialog).getByTestId("logo-input"), { target: { files: [file] } });
}

const sidebarMark = () => within(sidebar()).getByTestId("crew-mark");

describe("a crew's logo", () => {
  test("the owner picks one, it shows in the list, gets a background and goes", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Bakery");
    fake.addBot(crew.id, "Chief");
    renderApp(fake);
    await crewOpened("Bakery");
    expect(sidebarMark().dataset.mark).toBe("initial");

    let dialog = await editDialog("Bakery");
    pick(dialog, pngFile());
    // The preview shows the picture before it is saved, and its backgrounds.
    await within(dialog).findByRole("group", { name: "Background" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sidebarMark().dataset.mark).toBe("logo"));
    expect(fake.calls).toContainEqual(
      expect.objectContaining({
        method: "crews.setLogo",
        params: expect.objectContaining({ crewId: crew.id }),
      }),
    );
    await waitFor(() =>
      expect(sidebarMark().querySelector("img")?.getAttribute("src")).toMatch(
        /^data:image\/png;base64,/,
      ),
    );

    dialog = await editDialog("Bakery");
    fireEvent.click(within(dialog).getByRole("button", { name: "Crew color" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.crew(crew.id).logoBackground).toBe("crew"));

    dialog = await editDialog("Bakery");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sidebarMark().dataset.mark).toBe("initial"));
    expect(fake.crew(crew.id).logo).toBeNull();
  });

  test("what is not a picture is refused before it is sent", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Bakery");
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editDialog("Bakery");
    pick(dialog, new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/not an image/);
    expect(fake.calls.some((call) => call.method === "crews.setLogo")).toBe(false);
  });

  test("the logo is found on the company's website and picked", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Bakery");
    renderApp(fake);
    await crewOpened("Bakery");
    const dialog = await editDialog("Bakery");
    fireEvent.click(within(dialog).getByRole("button", { name: "Find on website" }));
    const address = within(dialog).getByLabelText("Company website");

    fireEvent.change(address, { target: { value: "nothing.example.com" } });
    fireEvent.keyDown(address, { key: "Enter" });
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/No logo found/);
    // Enter looked for the logo; it did not save the crew.
    expect(screen.getByRole("dialog", { name: "Edit crew" })).toBeDefined();

    fireEvent.change(address, { target: { value: "example.com" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Find" }));
    const found = await within(dialog).findByRole("list", {
      name: "Pictures found on the website",
    });
    fireEvent.click(within(found).getByRole("button", { name: "Use this one (180×180)" }));
    await within(dialog).findByRole("group", { name: "Background" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.crew(crew.id).logo).not.toBeNull());
  });

  test("a new crew is made with its logo", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    const dialog = await openNewCrewForm();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Studio" } });
    pick(dialog, pngFile());
    await within(dialog).findByRole("group", { name: "Background" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create crew" }));
    await waitFor(() => {
      const made = [...fake.crews.values()].find((crew) => crew.name === "Studio");
      expect(made?.logo).not.toBeNull();
    });
  });
});

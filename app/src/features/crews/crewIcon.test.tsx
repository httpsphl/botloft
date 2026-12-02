import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { CrewIcon } from "../../lib/protocol.gen";
import { crewOpened, openNewCrewForm, renderApp, sidebar } from "../../test/app";
import { CREW_ICONS } from "./crewIcons";
import { MarkView } from "./MarkView";

afterEach(cleanup);

/** A one-pixel PNG, as base64 and as a file the owner picks. */
const PNG_DATA =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const pngFile = () =>
  new File([Uint8Array.from(atob(PNG_DATA), (char) => char.charCodeAt(0))], "logo.png", {
    type: "image/png",
  });

async function editDialog(crew: string) {
  fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: new RegExp(`^${crew}`) }), {
    clientX: 100,
    clientY: 100,
  });
  const menu = screen.getByRole("menu", { name: `Actions for ${crew}` });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit crew" }));
  return screen.findByRole("dialog", { name: "Edit crew" });
}

/** Opens the icons in `dialog` and picks the one named `name`. */
function pickIcon(dialog: HTMLElement, name: string) {
  fireEvent.click(within(dialog).getByRole("button", { name: "Icon" }));
  const icons = within(dialog).getByRole("group", { name: "Icons" });
  fireEvent.click(within(icons).getByRole("button", { name }));
  return icons;
}

const sidebarMark = () => within(sidebar()).getByTestId("crew-mark");
const save = (dialog: HTMLElement) =>
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

describe("a crew's icon", () => {
  test("the owner picks one, it shows in place of the initial, and goes", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Channel");
    fake.addBot(crew.id, "Editor");
    renderApp(fake);
    await crewOpened("Channel");
    expect(sidebarMark().dataset.mark).toBe("initial");

    let dialog = await editDialog("Channel");
    const icons = pickIcon(dialog, "Clapperboard");
    // Every icon has a name, and the picked one is pressed.
    expect(within(icons).getAllByRole("button")).toHaveLength(CREW_ICONS.length);
    expect(
      within(icons).getByRole("button", { name: "Clapperboard" }).getAttribute("aria-pressed"),
    ).toBe("true");
    // An icon has no picture, so no background to choose.
    expect(within(dialog).queryByRole("group", { name: "Background" })).toBeNull();
    // Nothing is saved before Save.
    expect(fake.calls.some((call) => call.method === "crews.setIcon")).toBe(false);
    save(dialog);
    await waitFor(() => expect(sidebarMark().dataset.mark).toBe("icon"));
    expect(sidebarMark().dataset.icon).toBe("clapperboard");
    expect(fake.calls).toContainEqual(
      expect.objectContaining({
        method: "crews.setIcon",
        params: { crewId: crew.id, icon: "clapperboard" },
      }),
    );

    dialog = await editDialog("Channel");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    save(dialog);
    await waitFor(() => expect(sidebarMark().dataset.mark).toBe("initial"));
    expect(fake.crew(crew.id).icon).toBeNull();
  });

  test("an icon takes the logo's place, and a picture the icon's", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Bakery");
    await fake.call("crews.setLogo", {
      crewId: crew.id,
      image: { mediaType: "image/png", data: PNG_DATA },
    });
    renderApp(fake);
    await crewOpened("Bakery");
    expect(sidebarMark().dataset.mark).toBe("logo");

    let dialog = await editDialog("Bakery");
    expect(within(dialog).getByRole("group", { name: "Background" })).toBeDefined();
    pickIcon(dialog, "Rocket");
    expect(within(dialog).queryByRole("group", { name: "Background" })).toBeNull();
    save(dialog);
    await waitFor(() => expect(sidebarMark().dataset.icon).toBe("rocket"));
    expect(fake.crew(crew.id).logo).toBeNull();

    dialog = await editDialog("Bakery");
    fireEvent.change(within(dialog).getByTestId("logo-input"), {
      target: { files: [pngFile()] },
    });
    await within(dialog).findByRole("group", { name: "Background" });
    save(dialog);
    await waitFor(() => expect(sidebarMark().dataset.mark).toBe("logo"));
    expect(fake.crew(crew.id).icon).toBeNull();
  });

  test("a new crew is made with its icon", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    const dialog = await openNewCrewForm();
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Helpers" } });
    pickIcon(dialog, "Robot");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create crew" }));
    await waitFor(() => {
      const made = [...fake.crews.values()].find((one) => one.name === "Helpers");
      expect(made?.icon).toBe("bot");
    });
  });

  test("an icon this app does not know shows the initial", () => {
    const crew = {
      id: "crw_1",
      name: "Lab",
      color: "#3B78E7",
      logo: null,
      logoBackground: null,
      icon: "unicorn" as CrewIcon,
    };
    render(<MarkView crew={crew} logo={null} size={28} />);
    const mark = screen.getByTestId("crew-mark");
    expect(mark.dataset.mark).toBe("initial");
    expect(mark.textContent).toBe("L");
  });
});

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Folder, Info } from "lucide-react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Menu, type MenuItem } from "./Menu";

afterEach(cleanup);

function open(items: MenuItem[]) {
  render(<Menu label="Panels" icon={Info} items={items} />);
  fireEvent.click(screen.getByRole("button", { name: "Panels" }));
}

describe("menu rows", () => {
  test("a note is part of the row's name", () => {
    open([{ label: "Files", icon: Folder, checked: false, note: "2 new files", onSelect() {} }]);
    expect(screen.getByRole("menuitemradio", { name: /^Files,\s?2 new files$/ })).toBeDefined();
  });

  test("a checked row with an icon is still a radio row, marked checked", () => {
    open([
      { label: "Files", icon: Folder, checked: true, onSelect() {} },
      { label: "Details", icon: Info, checked: false, onSelect() {} },
    ]);
    const files = screen.getByRole("menuitemradio", { name: "Files" });
    expect(files.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("menuitemradio", { name: "Details" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  test("a row without `checked` stays a plain menu item", () => {
    open([{ label: "Close the panel", icon: Info, onSelect() {} }]);
    const row = screen.getByRole("menuitem", { name: "Close the panel" });
    expect(row.getAttribute("aria-checked")).toBeNull();
    expect(screen.queryByRole("menuitemradio")).toBeNull();
  });

  test("choosing a row runs it and closes the menu", () => {
    const onSelect = vi.fn();
    open([{ label: "Files", icon: Folder, checked: false, onSelect }]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Files" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

const three: MenuItem[] = [
  { label: "One", icon: Info, checked: false, onSelect() {} },
  { label: "Two", icon: Info, checked: false, onSelect() {} },
  { label: "Three", icon: Info, checked: false, onSelect() {} },
];
const button = () => screen.getByRole("button", { name: "Panels" });

describe("menu keyboard", () => {
  test("ArrowDown and ArrowUp on the button of the open list focus the first and last row", () => {
    open(three);
    fireEvent.keyDown(button(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "One" }));
    button().focus();
    fireEvent.keyDown(button(), { key: "ArrowUp" });
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Three" }));
  });

  test("on a closed menu the arrows move nothing", () => {
    render(<Menu label="Panels" icon={Info} items={three} />);
    button().focus();
    fireEvent.keyDown(button(), { key: "ArrowDown" });
    fireEvent.keyDown(button(), { key: "ArrowUp" });
    expect(document.activeElement).toBe(button());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("Escape with the focus in the list closes it and focuses the button", async () => {
    open(three);
    const row = screen.getByRole("menuitemradio", { name: "Two" });
    row.focus();
    fireEvent.keyDown(row, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(button());
  });

  test("Escape with the focus outside the menu closes it and leaves the focus alone", async () => {
    render(
      <>
        <input aria-label="Elsewhere" />
        <Menu label="Panels" icon={Info} items={three} />
      </>,
    );
    fireEvent.click(button());
    const input = screen.getByLabelText("Elsewhere");
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(input);
  });
});

describe("menu button hints", () => {
  test("a quiet text button has its label as the hint", () => {
    render(<Menu label="Panels, showing Files" icon={Info} text="Panels" quiet items={three} />);
    const quiet = screen.getByRole("button", { name: "Panels, showing Files" });
    expect(quiet.getAttribute("title")).toBe("Panels, showing Files");
    expect(quiet.textContent).toBe("Panels");
  });

  test("the icon-only button keeps its label as the hint", () => {
    render(<Menu label="More actions" icon={Info} items={three} />);
    expect(screen.getByRole("button", { name: "More actions" }).getAttribute("title")).toBe(
      "More actions",
    );
  });
});

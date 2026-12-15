import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import { prefs } from "../shell/prefs";
import { crewOpened, renderApp } from "../test/app";
import { Dialog } from "./Dialog";

afterEach(() => {
  cleanup();
  prefs.sidebar.reset();
});

const slot = () =>
  screen
    .getByRole("navigation", { name: "Crews", hidden: true })
    .closest(".sidebar-slot") as HTMLElement;

describe("the app's shortcuts under a dialog", () => {
  test("Ctrl+K, Ctrl+, and Ctrl+B wait while a dialog is open", async () => {
    const fake = new FakeBotloft();
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    const dialog = render(
      <Dialog title="Edit Ops" onClose={() => {}}>
        <input aria-label="Name" />
      </Dialog>,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(screen.queryByLabelText("Search the chats")).toBeNull();
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();
    expect(slot().dataset.open).toBe("true");
    expect(screen.getByRole("heading", { level: 1, name: "Ops" })).toBeDefined();

    dialog.unmount();
    await act(() => Promise.resolve());
    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(slot().dataset.open).toBe("false");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByLabelText("Search the chats")).toBeDefined();
  });
});

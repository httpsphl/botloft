import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { expectCrash } from "../../test/crashes";

// The details panel breaks whenever it is drawn.
vi.mock("./BotDetails", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./BotDetails")>()),
  Details: () => {
    throw new TypeError("the details broke");
  },
}));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const crashed = () =>
  screen.queryByRole("complementary", { name: "This panel could not be shown" });

describe("a panel beside the chat that breaks while drawn", () => {
  test("leaves the chat, and Close panel closes it for good", async () => {
    expectCrash();
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    fake.setBotState(fake.addBot(ops.id, "Scout").id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    await screen.findByRole("region", { name: "Chat with Scout" });

    fireEvent.click(screen.getByRole("button", { name: /^Show details/ }));
    const panel = crashed();
    expect(panel).not.toBeNull();
    expect(document.activeElement).toBe(
      within(panel as HTMLElement).getByRole("button", { name: "Close panel" }),
    );
    // The chat beside it still works.
    expect(screen.getByRole("region", { name: "Chat with Scout" })).toBeDefined();
    const field = screen.getByLabelText("Message to Scout") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Still here" } });
    expect(field.value).toBe("Still here");

    fireEvent.click(within(panel as HTMLElement).getByRole("button", { name: "Close panel" }));
    expect(crashed()).toBeNull();
    expect(screen.getByRole("button", { name: /^Show details/ })).toBeDefined();
    // Another panel opens as usual after it.
    fireEvent.click(screen.getByRole("button", { name: /^Show files/ }));
    expect(screen.getByRole("complementary", { name: "Files from Scout" })).toBeDefined();
    expect(crashed()).toBeNull();
    // Leaves the draft as it was.
    fireEvent.change(field, { target: { value: "" } });
  });
});

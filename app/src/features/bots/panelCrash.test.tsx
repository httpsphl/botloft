import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { fakeSupportSent } from "../../lib/fakeSupport";
import { crewOpened, openBot, openPanel, panelsButton, renderApp } from "../../test/app";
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
    fake.setBotState(fake.addBot(ops.id, "Writer").id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    await screen.findByRole("region", { name: "Chat with Scout" });

    openPanel("Details");
    const panel = crashed();
    expect(panel).not.toBeNull();
    // Opened from the list, the keyboard stays on the button that did it.
    expect(document.activeElement).toBe(panelsButton());

    // The panel that comes back broken while the focus is nowhere takes it.
    openBot("Writer");
    await screen.findByRole("region", { name: "Chat with Writer" });
    (document.activeElement as HTMLElement | null)?.blur();
    openBot("Scout");
    await screen.findByRole("region", { name: "Chat with Scout" });
    const again = await waitFor(() => {
      const found = crashed();
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(document.activeElement).toBe(within(again).getByRole("button", { name: "Close panel" }));
    expect(panelsButton().getAttribute("aria-label")).toBe("Panels, showing Details");
    // The chat beside it still works.
    expect(screen.getByRole("region", { name: "Chat with Scout" })).toBeDefined();
    const field = screen.getByLabelText("Message to Scout") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Still here" } });
    expect(field.value).toBe("Still here");

    fireEvent.click(within(again).getByRole("button", { name: "Close panel" }));
    expect(crashed()).toBeNull();
    expect(panelsButton().getAttribute("aria-label")).not.toContain("showing");
    // Another panel opens as usual after it.
    openPanel("Files");
    expect(screen.getByRole("complementary", { name: "Files from Scout" })).toBeDefined();
    expect(crashed()).toBeNull();
    // Leaves the draft as it was.
    fireEvent.change(field, { target: { value: "" } });
  });

  test("sends a report from a dialog, and the panel stays as it was", async () => {
    expectCrash();
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    fake.setBotState(fake.addBot(ops.id, "Scout").id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    await screen.findByRole("region", { name: "Chat with Scout" });
    openPanel("Details");
    const panel = crashed() as HTMLElement;
    expect(within(panel).getByText(/Technical text, in English/)).toBeDefined();
    fireEvent.click(within(panel).getByRole("button", { name: "Send report" }));
    const dialog = await screen.findByRole("dialog", { name: "Report this problem" });
    expect(within(dialog).getByText("What goes along").closest("details")?.textContent).toContain(
      "the details broke",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    expect(await within(dialog).findByText(/Sent\. If there is an answer/)).toBeDefined();
    expect(fakeSupportSent(fake)).toMatchObject([{ kind: "problem" }]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(crashed()).not.toBeNull();
  });
});

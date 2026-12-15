import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { ChatBody } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { crashesSoFar, expectCrash } from "../../test/crashes";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a chat row that breaks while drawn", () => {
  test("shows one quiet line, with nothing of the item, and the other rows stay", async () => {
    expectCrash();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout");
    fake.setBotState(scout.id, "idle");
    fake.chat.reply(scout.id, "Before the broken one");
    // A notice of a kind this app does not know how to draw.
    fake.chat.add(scout.id, {
      kind: "notice",
      level: "mystery",
      text: "Private words",
    } as unknown as ChatBody);
    fake.chat.reply(scout.id, "After the broken one");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");

    const chat = await screen.findByRole("list", { name: "Messages" });
    await within(chat).findByText("This message could not be shown.");
    expect(within(chat).getByText("Before the broken one")).toBeDefined();
    expect(within(chat).getByText("After the broken one")).toBeDefined();
    expect(within(chat).queryByText(/Private words/)).toBeNull();
    expect(within(chat).queryByRole("button", { name: "Try again" })).toBeNull();
    expect(crashesSoFar().length).toBeGreaterThan(0);
  });
});

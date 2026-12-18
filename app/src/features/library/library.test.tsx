// The library on the rail (spec 51): what every agent made, found, opened
// and followed back to its conversation.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { rail, renderApp } from "../../test/app";

afterEach(cleanup);

const HOUR = 3_600_000;

/** Two crews and an assistant, each with something made. */
async function world() {
  const fake = new FakeBotloft();
  // Noon, so that an hour before is the same day.
  fake.now = new Date().setHours(12, 0, 0, 0);
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout");
  const cook = fake.addBot(fake.addCrew("Kitchen").id, "Cook");
  const ana = await fake.call("bots.create", { name: "Ana", role: "Helps", instructions: "" });
  for (const bot of [scout, cook, ana]) {
    fake.setBotState(bot.id, "idle");
  }
  fake.files.add(scout.id, "notes.txt", {
    text: "Remember the milk.",
    writtenByBot: true,
    at: fake.now - HOUR / 2,
  });
  fake.files.add(cook.id, "bread.png", { data: "AAAA", at: fake.now - HOUR });
  fake.files.add(ana.id, "trip.csv", { text: "a,b", writtenByBot: true, at: fake.now - 2 * HOUR });
  return { fake, scout, cook, ana };
}

async function opened(fake: FakeBotloft) {
  renderApp(fake);
  await screen.findByRole("heading", { level: 1, name: "Home" });
  fireEvent.click(within(rail()).getByRole("button", { name: "Library" }));
  await screen.findByRole("heading", { level: 1, name: "Library" });
}

const chip = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name });
const today = () => screen.findByRole("list", { name: "Today" });
const rows = async () =>
  within(await today())
    .getAllByRole("button")
    .map((row) => row.querySelector(".font-medium.text-sm")?.textContent);

describe("the library", () => {
  test("lists what every agent made, newest first, with whose it is", async () => {
    const { fake } = await world();
    await opened(fake);
    expect(await rows()).toEqual(["notes.txt", "bread.png", "trip.csv"]);
    const list = within(await today());
    expect(list.getByTitle("Scout · Ops")).toBeDefined();
    expect(list.getByTitle("Ana · Assistant")).toBeDefined();
    // Nobody is known to have made it: it is in the crew's folder, no more.
    expect(list.getByTitle("Kitchen's folder")).toBeDefined();
  });

  test("is found by kind, by crew and by name", async () => {
    const { fake } = await world();
    await opened(fake);
    await today();
    fireEvent.click(chip(/^Pictures/));
    expect(within(await today()).getAllByRole("button")).toHaveLength(1);
    expect(within(await today()).getByText("bread.png")).toBeDefined();
    fireEvent.click(chip(/^All/));

    fireEvent.click(screen.getByRole("button", { name: /^From/ }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Every agent",
      "Ana",
      "Kitchen",
      "Ops",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Ana" }));
    expect(await rows()).toEqual(["trip.csv"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search the library" }), {
      target: { value: "milk" },
    });
    expect(screen.getByText("Nothing in the library matches that.")).toBeDefined();
  });

  test("opens a file in the page, and goes back to the same line", async () => {
    const { fake } = await world();
    await opened(fake);
    fireEvent.click(within(await today()).getByRole("button", { name: /notes\.txt/ }));
    const reader = await screen.findByRole("region", { name: "notes.txt" });
    expect(document.activeElement).toBe(reader);
    expect(await within(reader).findByText("Remember the milk.")).toBeDefined();
    expect(screen.queryByRole("list", { name: "Today" })).toBeNull();

    fireEvent.click(within(reader).getByRole("button", { name: "Back to the library" }));
    const row = within(await today()).getByRole("button", { name: /notes\.txt/ });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  test("goes to the conversation of who made it, when somebody is known to have", async () => {
    const { fake } = await world();
    await opened(fake);
    fireEvent.click(within(await today()).getByRole("button", { name: /bread\.png/ }));
    const picture = await screen.findByRole("region", { name: "bread.png" });
    expect(within(picture).queryByRole("button", { name: "Open the conversation" })).toBeNull();
    fireEvent.click(within(picture).getByRole("button", { name: "Back to the library" }));

    fireEvent.click(within(await today()).getByRole("button", { name: /notes\.txt/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Open the conversation" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Scout" })).toBeDefined();
  });

  test("a document shows at once, changes in place, and opens to read", async () => {
    const { fake, cook } = await world();
    await opened(fake);
    await today();
    const reads = () => fake.calls.filter((call) => call.method === "library.list").length;
    const before = reads();
    let item = "";
    act(() => {
      item = fake.cards.document(cook.id, { kind: "plan", summary: "Soup on Monday." }, "Menu", [
        { type: "text", text: "Onion soup." },
      ]).id;
    });
    expect((await rows())[0]).toBe("Menu");
    act(() => {
      fake.cards.document(
        cook.id,
        { kind: "plan", summary: "Soup on Monday." },
        "Winter menu",
        [{ type: "text", text: "Onion soup." }],
        item,
      );
    });
    expect(await rows()).toEqual(["Winter menu", "notes.txt", "bread.png", "trip.csv"]);
    expect(reads()).toBe(before);

    fireEvent.click(within(await today()).getByRole("button", { name: /Winter menu/ }));
    const reader = await screen.findByRole("region", { name: "Winter menu" });
    expect(within(reader).getByText("Onion soup.")).toBeDefined();
    fireEvent.click(within(reader).getByRole("button", { name: "Open the conversation" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Cook" })).toBeDefined();
  });

  test("a file gone while it is open goes back to the list", async () => {
    const { fake, scout } = await world();
    await opened(fake);
    fireEvent.click(within(await today()).getByRole("button", { name: /notes\.txt/ }));
    await screen.findByRole("region", { name: "notes.txt" });
    fake.files.remove(scout.id, "C:\\Work\\notes.txt");
    act(() => {
      fake.chat.turn(scout.id);
    });
    await waitFor(() => expect(screen.queryByRole("region", { name: "notes.txt" })).toBeNull(), {
      timeout: 3000,
    });
    expect(await rows()).toEqual(["bread.png", "trip.csv"]);
  });

  test("with nothing made yet, it says what will show up", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout");
    await opened(fake);
    expect(await screen.findByText("Nothing here yet")).toBeDefined();
    expect(screen.queryByRole("searchbox", { name: "Search the library" })).toBeNull();
  });

  test("a failure says so and tries again; an older Botloft says what to do", async () => {
    const { fake } = await world();
    fake.failNext("library.list", new RpcError(RpcErrorCode.internalError, "disk on fire"));
    await opened(fake);
    expect(await screen.findByText("Couldn't open the library")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await rows()).toHaveLength(3);
    cleanup();

    fake.failNext("library.list", new RpcError(RpcErrorCode.methodNotFound, "unknown method"));
    await opened(fake);
    expect(await screen.findByText("The library is not available here yet")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { FakeBotloft } from "../../lib/fake";
import { cleanAfterEach, item, newsOf } from "./newsScreens";

cleanAfterEach();

const rowOf = async (title: string) =>
  within((await screen.findByRole("heading", { name: title })).closest("li") as HTMLElement);

function follow(fake: FakeBotloft, botId: string) {
  return fake.trackers.add({
    botId,
    title: "Coffee machine",
    kind: "watch",
    check: "Look",
    schedule: { kind: "interval", minutes: 60 },
    status: "R$ 890",
  });
}

describe("what an item links to", () => {
  test("a document of the agent opens beside the chat", async () => {
    await newsOf("Ana", (fake, ana) => {
      const doc = fake.cards.document(
        ana,
        { kind: "report", summary: "Sales went up." },
        "Weekly sales",
        [{ type: "text", text: "Up." }],
      );
      fake.posts.add(item(ana, "The week", { read: true, cardId: doc.id }));
      fake.posts.add(item(ana, "Gone link", { read: true, cardId: "cht_missing" }));
    });
    const week = await rowOf("The week");
    fireEvent.click(await week.findByRole("button", { name: "Open the document" }));
    const panel = await screen.findByRole("complementary", { name: "Ana's document" });
    expect(within(panel).getByRole("heading", { level: 1, name: "Weekly sales" })).toBeTruthy();
    // A document that cannot be found has no button.
    expect(
      (await rowOf("Gone link")).queryByRole("button", { name: "Open the document" }),
    ).toBeNull();
  });

  test("an item of a followed thing goes to Following; once it is gone, no link", async () => {
    await newsOf("Ana", (made, id) => {
      const tracker = follow(made, id);
      made.posts.add(
        item(id, "Coffee machine", { read: true, source: "tracker", trackerId: tracker.id }),
      );
      made.posts.add(item(id, "Orphan", { read: true, trackerId: "trk_gone" }));
    });
    expect((await rowOf("Orphan")).queryByRole("button", { name: "See in Following" })).toBeNull();
    fireEvent.click(
      (await rowOf("Coffee machine")).getByRole("button", { name: "See in Following" }),
    );
    expect(await screen.findByRole("tab", { name: /^Following/, selected: true })).toBeTruthy();
    // The thing the item is about comes up already open.
    const row = await screen.findByRole("button", { name: /Coffee/, expanded: true });
    // The keyboard is on it, not lost with the tab that went away.
    expect(document.activeElement).toBe(row);
    expect(row).toBeTruthy();
  });
});

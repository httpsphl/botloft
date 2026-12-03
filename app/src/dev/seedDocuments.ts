// Dev only: documents the Analyst showed (spec 48), a decision with every
// document block and a short plan, to see the chat card and the reading
// panel in the preview.

import type { FakeBotloft } from "../lib/fake";
import type { BotId } from "../lib/protocol.gen";

export function seedDocuments(fake: FakeBotloft, analyst: BotId): void {
  const now = fake.now;
  fake.now = now - 90 * 1000;
  fake.chat.tool(analyst, "mcp__botloft__show_document", { status: "done" });
  fake.cards.document(
    analyst,
    {
      kind: "decision",
      summary:
        "Selling the new sourdough line online can start in two weeks. The own shop costs less each month; the marketplace brings buyers sooner. I recommend the own shop.",
    },
    "Where to sell the sourdough line",
    [
      {
        type: "stats",
        items: [
          { label: "Budget", value: "R$ 12.400", note: "Photos, site and the first ads" },
          { label: "Ready in", value: "2 weeks" },
          { label: "Expected orders", value: "40/week", note: "After the first month" },
        ],
      },
      { type: "heading", text: "The options" },
      {
        type: "options",
        items: [
          {
            id: "shop",
            title: "Own online shop",
            text: "A small shop on our own site, with delivery by the current courier.",
            pros: ["No fee per sale", "Our brand and our customers"],
            cons: ["Slower to find buyers"],
            recommended: true,
          },
          {
            id: "market",
            title: "Marketplace",
            text: "List the line on the big food marketplace.",
            pros: ["Buyers from day one"],
            cons: ["16% fee per sale", "Their rules on delivery times"],
            recommended: false,
          },
        ],
      },
      {
        type: "callout",
        tone: "warning",
        title: "Before deciding",
        text: "The courier's contract ends in **March**; a new price may change the numbers.",
      },
      { type: "heading", text: "Plan with the own shop" },
      {
        type: "steps",
        items: [
          {
            title: "Photos of the line",
            text: "Six loaves, on the counter by the window.",
            status: "done",
          },
          { title: "Shop pages and prices", status: "doing" },
          { title: "First ads", text: "R$ 50 a day for two weeks." },
        ],
      },
      { type: "heading", text: "What is still missing" },
      {
        type: "checklist",
        items: [
          { text: "Bank account for the shop", done: true },
          { text: "Logo for the boxes", done: false },
          { text: "Delivery price table", done: false },
        ],
      },
    ],
  );
  fake.now = now;
}

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { CardBlock, CardDocument, ChatItem, ChatItemId } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A crew "Ops" with @analyst, its chat open. */
async function analystChat() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const analyst = fake.addBot(ops.id, "Analyst", "Crunches numbers");
  fake.setBotState(analyst.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Analyst");
  const chat = await screen.findByRole("list", { name: "Messages" });
  return { fake, analyst, chat };
}

const decision: CardDocument = {
  kind: "decision",
  summary: "Two ways to sell the new line. I recommend the own shop.",
};

const blocks: CardBlock[] = [
  { type: "stats", items: [{ label: "Budget", value: "R$ 12.400", note: "First month" }] },
  { type: "heading", text: "The options" },
  {
    type: "options",
    items: [
      {
        id: "shop",
        title: "Own shop",
        pros: ["No fee per sale"],
        cons: ["Slower start"],
        recommended: true,
      },
      { id: "market", title: "Marketplace", pros: [], cons: ["16% fee"], recommended: false },
    ],
  },
  { type: "heading", text: "The plan" },
  {
    type: "steps",
    items: [
      { title: "Photos", status: "done" },
      { title: "Shop pages", status: "doing" },
    ],
  },
  {
    type: "callout",
    tone: "warning",
    title: "Before deciding",
    text: "The courier's **price** may change.",
  },
  { type: "heading", text: "Missing" },
  {
    type: "checklist",
    items: [
      { text: "Bank account", done: true },
      { text: "Logo", done: false },
    ],
  },
];

function show(fake: FakeBotloft, botId: string, card?: ChatItemId, doc = decision): ChatItem {
  let item: ChatItem | null = null;
  act(() => {
    if (!card) {
      fake.chat.tool(botId, "mcp__botloft__show_document", { status: "done" });
    }
    item = fake.cards.document(botId, doc, "Where to sell", blocks, card);
  });
  if (!item) {
    throw new Error("no document");
  }
  return item;
}

describe("agent documents", () => {
  test("a document shows as a compact card and opens to read beside the chat", async () => {
    const { fake, analyst, chat } = await analystChat();
    show(fake, analyst.id);
    const card = within(chat).getByRole("region", { name: "Analyst's document: Where to sell" });
    expect(within(card).getByText("Decision")).toBeDefined();
    expect(within(card).getByText(decision.summary)).toBeDefined();
    expect(within(card).getByText("Waiting for your answer")).toBeDefined();
    // The card stands for the call, and only the panel shows the blocks.
    expect(within(chat).queryByText("Show you a document")).toBeNull();
    expect(within(chat).queryByText("Own shop")).toBeNull();
    expect(within(sidebar()).getByText("Document: Where to sell")).toBeDefined();

    fireEvent.click(within(card).getByRole("button", { name: "Open document" }));
    const panel = await screen.findByRole("complementary", { name: "Analyst's document" });
    expect(within(panel).getByRole("heading", { level: 1, name: "Where to sell" })).toBeDefined();
    expect(within(panel).getByText("R$ 12.400")).toBeDefined();
    // Three sections give the document its contents.
    const contents = within(panel).getByRole("navigation", { name: "In this document" });
    expect(
      within(contents)
        .getAllByRole("button")
        .map((one) => one.textContent),
    ).toEqual(["1The options", "2The plan", "3Missing"]);
    const shop = within(panel).getByRole("region", { name: "Own shop" });
    expect(within(shop).getByText("Recommended")).toBeDefined();
    expect(within(shop).getByRole("list", { name: "For" }).textContent).toBe("No fee per sale");
    expect(within(shop).getByRole("list", { name: "Against" }).textContent).toBe("Slower start");
    expect(within(panel).getByText("In progress")).toBeDefined();
    const note = within(panel).getByRole("note", { name: "Before deciding" });
    expect(within(note).getByText("price").tagName).toBe("STRONG");
    expect(within(panel).getByText("Done: Bank account")).toBeDefined();
    expect(within(panel).getByText("Not done: Logo")).toBeDefined();

    // Choosing an option answers like a card's button.
    fireEvent.click(within(shop).getByRole("button", { name: "Choose this" }));
    await within(panel).findByText("You chose “Own shop”");
    const id = fake.chat.items.find((item) => item.body.kind === "card")?.id;
    expect(fake.calls.at(-1)).toEqual({
      method: "chat.act",
      params: { itemId: id, version: 1, button: "shop" },
    });
    expect(fake.conversation.messages.at(-1)?.body).toBe("Own shop");
    const market = within(panel).getByRole("region", { name: "Marketplace" });
    expect(
      (within(market).getByRole("button", { name: "Choose this" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    // The chat card says it too, and waits no more.
    expect(within(card).getByText("You chose “Own shop”")).toBeDefined();
    expect(within(card).queryByText("Waiting for your answer")).toBeNull();
  });

  test("a new version reaches the open panel, which closes with its X", async () => {
    const { fake, analyst, chat } = await analystChat();
    const first = show(fake, analyst.id);
    fireEvent.click(within(chat).getByRole("button", { name: "Open document" }));
    const panel = await screen.findByRole("complementary", { name: "Analyst's document" });
    expect(within(panel).getByText(decision.summary)).toBeDefined();

    show(fake, analyst.id, first.id, { kind: "plan", summary: "The own shop it is." });
    expect(within(panel).getByText("The own shop it is.")).toBeDefined();
    expect(within(panel).getByText("Plan")).toBeDefined();
    expect(within(panel).queryByText(decision.summary)).toBeNull();
    const card = within(chat).getByRole("region", { name: "Analyst's document: Where to sell" });
    expect(within(card).getByText(/^Updated /)).toBeDefined();

    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Analyst's document" })).toBeNull(),
    );
  });

  test("document blocks show in a card too", async () => {
    const { fake, analyst, chat } = await analystChat();
    act(() => {
      fake.chat.tool(analyst.id, "mcp__botloft__show_card", { status: "done" });
      fake.cards.show(analyst.id, "Week", [
        { type: "stats", items: [{ label: "Orders", value: "41" }] },
        { type: "checklist", items: [{ text: "Invoices sent", done: true }] },
      ]);
    });
    const card = within(chat).getByRole("region", { name: "Analyst's card: Week" });
    expect(within(card).getByText("41")).toBeDefined();
    expect(within(card).getByText("Done: Invoices sent")).toBeDefined();
  });
});

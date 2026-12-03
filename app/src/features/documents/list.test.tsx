import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { CardBlock, CardDocument } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

const blocks: CardBlock[] = [
  { type: "text", text: "The details." },
  { type: "buttons", buttons: [{ id: "go", label: "Go" }] },
];
const plan: CardDocument = { kind: "plan", summary: "Three steps in two weeks." };
const report: CardDocument = { kind: "report", summary: "Sales went up." };

async function analyst() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const bot = fake.addBot(ops.id, "Analyst", "Crunches numbers");
  fake.setBotState(bot.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Analyst");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, bot };
}

const panel = () => screen.findByRole("complementary", { name: "Analyst's document" });

describe("the agent's documents", () => {
  test("the header opens them, newest first, and each opens to read", async () => {
    const { fake, bot } = await analyst();
    act(() => {
      fake.cards.document(bot.id, plan, "Launch plan", blocks);
      fake.cards.show(bot.id, "Not a document", [{ type: "text", text: "Hi" }]);
      fake.cards.document(bot.id, report, "Weekly sales", [{ type: "text", text: "Up." }]);
    });
    fireEvent.click(screen.getByRole("button", { name: "Show documents" }));
    const shown = await panel();
    const list = await within(shown).findByRole("list", { name: "Documents" });
    const titles = within(list)
      .getAllByRole("button")
      .map((row) => row.querySelector(".font-semibold")?.textContent);
    expect(titles).toEqual(["Weekly sales", "Launch plan"]);
    // The plan still waits for the owner's answer.
    expect(
      within(within(list).getAllByRole("listitem")[1] as HTMLElement).getByText(
        "Waiting for your answer",
      ),
    ).toBeDefined();

    fireEvent.click(within(list).getByRole("button", { name: /Launch plan/ }));
    expect(within(shown).getByRole("heading", { level: 1, name: "Launch plan" })).toBeDefined();
    fireEvent.click(within(shown).getByRole("button", { name: "All documents" }));
    expect(await within(shown).findByRole("list", { name: "Documents" })).toBeDefined();

    // The same button closes the panel.
    fireEvent.click(screen.getByRole("button", { name: "Hide documents" }));
    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Analyst's document" })).toBeNull(),
    );
  });

  test("with none yet it says so, and a new one shows up on top", async () => {
    const { fake, bot } = await analyst();
    fireEvent.click(screen.getByRole("button", { name: "Show documents" }));
    const shown = await panel();
    expect(
      await within(shown).findByText("Analyst has not shown you any document yet"),
    ).toBeDefined();
    act(() => {
      fake.cards.document(bot.id, plan, "Launch plan", blocks);
    });
    const list = await within(shown).findByRole("list", { name: "Documents" });
    expect(within(list).getByText("Launch plan")).toBeDefined();
  });
});

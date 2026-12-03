import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { FAKE_PDF } from "../../lib/fakeCards";
import { FakeHost } from "../../lib/fakeHost";
import type { CardBlock } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";
import { fileName, PAGE_CSP } from "./page";
import { usedCss } from "./pageCss";

afterEach(cleanup);

const blocks: CardBlock[] = [
  { type: "stats", items: [{ label: "Budget", value: "R$ 12.400" }] },
  {
    type: "options",
    items: [
      { id: "shop", title: "Own shop", pros: ["No fee"], cons: [], recommended: true },
      { id: "market", title: "Marketplace", pros: [], cons: ["16% fee"], recommended: false },
    ],
  },
  { type: "buttons", buttons: [{ id: "later", label: "Decide later" }] },
];

/** @analyst's decision, open in the reading panel. */
async function openDocument() {
  const fake = new FakeBotloft();
  const host = new FakeHost();
  const ops = fake.addCrew("Ops");
  const analyst = fake.addBot(ops.id, "Analyst", "Crunches numbers");
  fake.setBotState(analyst.id, "idle");
  renderApp(fake, host);
  await crewOpened("Ops");
  openBot("Analyst");
  const chat = await screen.findByRole("list", { name: "Messages" });
  act(() => {
    fake.chat.tool(analyst.id, "mcp__botloft__show_document", { status: "done" });
    fake.cards.document(
      analyst.id,
      { kind: "decision", summary: "Two ways to sell <the line>." },
      "Where: to sell?",
      blocks,
    );
  });
  fireEvent.click(within(chat).getByRole("button", { name: "Open document" }));
  const panel = await screen.findByRole("complementary", { name: "Analyst's document" });
  return { fake, host, panel };
}

function saveAs(panel: HTMLElement, format: "PDF" | "Web page (HTML)") {
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("menuitem", { name: format }));
}

const text = (bytes: number[]) => new TextDecoder().decode(new Uint8Array(bytes));

describe("saving a document", () => {
  test("as a PDF, printed from the page where the owner picks", async () => {
    const { fake, host, panel } = await openDocument();
    // The owner chose first; the saved page shows the answer.
    fireEvent.click(
      within(within(panel).getByRole("region", { name: "Own shop" })).getByRole("button", {
        name: "Choose this",
      }),
    );
    await within(panel).findByText("You chose “Own shop”");

    saveAs(panel, "PDF");
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    const [saved] = host.transfers.downloads;
    expect(saved?.name).toBe("Where to sell.pdf");
    expect(text(saved?.bytes ?? [])).toBe(FAKE_PDF);

    const [page] = fake.cards.printed;
    expect(page).toMatch(/^<!doctype html>\n<html lang="en" data-theme="light">/);
    expect(page).toContain(`<meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">`);
    expect(page).toContain("<title>Where: to sell?</title>");
    expect(page).toContain("Two ways to sell &lt;the line&gt;.");
    expect(page).toContain("R$ 12.400");
    expect(page).toContain("Recommended");
    expect(page).toContain("Chosen");
    expect(page).toContain("You chose “Own shop”");
    expect(page).toContain("Made by Analyst in Botloft");
    // Nothing to press on paper.
    expect(page).not.toContain("Choose this");
    expect(page).not.toContain("Decide later");
    expect(page).not.toContain("<script");
  });

  test("as a web page, the same page", async () => {
    const { fake, host, panel } = await openDocument();
    saveAs(panel, "Web page (HTML)");
    await waitFor(() => expect(host.transfers.downloads[0]?.kept).toBe(true));
    const [saved] = host.transfers.downloads;
    expect(saved?.name).toBe("Where to sell.html");
    const page = text(saved?.bytes ?? []);
    expect(page).toContain('<div class="doc-page">');
    expect(page).toContain("Made by Analyst in Botloft");
    expect(fake.cards.printed).toEqual([]);
  });

  test("a PDF without Edge or Chrome says so and keeps nothing", async () => {
    const { fake, host, panel } = await openDocument();
    fake.cards.noBrowser = true;
    saveAs(panel, "PDF");
    expect(await screen.findByText(/found neither on this computer/)).toBeDefined();
    expect(host.transfers.downloads[0]?.kept).toBe(false);
  });

  test("a cancelled Save dialog prints nothing", async () => {
    const { fake, host, panel } = await openDocument();
    host.transfers.saveChosen = false;
    saveAs(panel, "PDF");
    await waitFor(() => expect(within(panel).getByRole("button", { name: "Save" })).toBeDefined());
    expect(fake.cards.printed).toEqual([]);
    expect(host.transfers.downloads).toEqual([]);
  });
});

describe("the saved page", () => {
  test("its name keeps what Windows takes", () => {
    expect(fileName('Plan: "Q1" <draft>/v2?', "Plan", "pdf")).toBe("Plan Q1 draft v2.pdf");
    expect(fileName("  ...  ", "Plan", "html")).toBe("Plan.html");
    expect(fileName("a".repeat(120), "Plan", "pdf")).toBe(`${"a".repeat(80)}.pdf`);
  });

  test("carries only the app's rules it uses", () => {
    const style = document.createElement("style");
    style.textContent = `
      .used { color: red; }
      .unused { color: blue; }
      .used::before { content: "x"; }
      @media print { .used { color: green; } .gone { color: black; } }
      @keyframes spin { to { transform: rotate(1turn); } }
    `;
    document.head.append(style);
    try {
      const css = usedCss('<p class="used">Hi</p>');
      expect(css).toContain(".used {");
      expect(css).toContain(".used::before");
      expect(css).toMatch(/@media print \{\n\.used \{ color: green; \}\n\}/);
      expect(css).not.toContain(".unused");
      expect(css).not.toContain(".gone");
      expect(css).not.toContain("@keyframes");
    } finally {
      style.remove();
    }
  });
});

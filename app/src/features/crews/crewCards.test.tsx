import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { when } from "../../lib/format";
import type { BotState } from "../../lib/protocol.gen";
import { crewOpened, renderApp, sidebar } from "../../test/app";
import { BotStateBadge } from "../bots/BotStateBadge";

afterEach(cleanup);

const card = (name: string) =>
  within(screen.getByRole("region", { name: "Ops" }))
    .getByText(name, { selector: "span" })
    .closest("button") as HTMLElement;

describe("the agents' cards on the crew's page", () => {
  test("a free agent says when it last did something, where a busy one shows its state", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    const writer = fake.addBot(ops.id, "Writer", "Writes drafts");
    const reviewer = fake.addBot(ops.id, "Reviewer", "Checks facts");
    fake.setBotState(scout.id, "idle");
    fake.setBotState(writer.id, "busy");
    fake.setBotState(reviewer.id, "idle");
    const reply = fake.chat.reply(scout.id, "Found three sources.");
    renderApp(fake);
    await crewOpened("Ops");

    expect(within(card("Scout")).getByText(`Last active: ${when(reply.createdAt)}`)).toBeDefined();
    expect(within(card("Reviewer")).getByText("Nothing done yet")).toBeDefined();
    expect(within(card("Writer")).getByText("Working")).toBeDefined();
    expect(within(card("Writer")).queryByText(/Last active|Nothing done/)).toBeNull();
  });

  test("the mascot stands big on its block, its state said in words and not by its head", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const writer = fake.addBot(ops.id, "Writer", "Writes drafts");
    fake.setBotState(writer.id, "needs_approval");
    renderApp(fake);
    await crewOpened("Ops");

    // Its name is also in what waits for the owner, so the card is found by its @.
    const writerCard = screen.getByRole("button", { name: /@writer/ });
    const toy = writerCard.querySelector<HTMLElement>(".toy-bot");
    expect(toy?.style.width).toBe("88px");
    expect(toy?.querySelector(".avatar-badge")).toBeNull();
    expect(within(writerCard).getByText("Needs approval")).toBeDefined();
    // In the list, the same agent keeps the sign by its head.
    const row = within(sidebar()).getByRole("button", { name: /^Writer/ });
    expect(row.querySelector(".avatar-badge")).not.toBeNull();
  });
});

describe("the crews' cards on the home", () => {
  test("each stands on its block, with its agents or the mark of a crew with none", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
    fake.addCrew("Empty");
    renderApp(fake);
    await screen.findByRole("heading", { level: 1, name: "Home" });
    const block = (name: string) =>
      within(screen.getByRole("main"))
        .getByText(name, { selector: "span" })
        .closest("button")
        ?.querySelector(".bg-plate") as HTMLElement;
    expect(block("Ops").querySelector(".toy-bot")).not.toBeNull();
    const empty = block("Empty");
    expect(empty.querySelector(".toy-bot")).toBeNull();
    expect(empty.querySelector("svg")).not.toBeNull();
  });
});

describe("a state in the list", () => {
  const badge = (state: BotState, compact: boolean) => {
    const { container } = render(
      <BotStateBadge bot={{ state, paused: false }} compact={compact} />,
    );
    return { words: container.querySelector("span"), sign: container.querySelector("svg") };
  };

  test("is said in gray, and only the sign of what waits keeps its color", () => {
    const { words, sign } = badge("needs_approval", true);
    expect(words?.className).toContain("text-muted");
    expect(words?.className).not.toContain("text-warn");
    expect(sign?.getAttribute("class")).toContain("text-warn");
  });

  test("at work, the sign is gray too", () => {
    const { words, sign } = badge("busy", true);
    expect(words?.className).toContain("text-muted");
    expect(sign?.getAttribute("class")).not.toContain("text-w");
  });

  test("something wrong stays red, words and all; off the list, every state has its color", () => {
    expect(badge("auth_error", true).words?.className).toContain("text-danger");
    expect(badge("needs_approval", false).words?.className).toContain("text-warn");
  });
});

describe("a crew's card on Home", () => {
  test("shows up to four faces on its block and counts the rest", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    for (const name of ["Ana", "Bia", "Caio", "Davi", "Eva", "Fabio"]) {
      fake.addBot(ops.id, name);
    }
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));

    const count = await screen.findByText("+2");
    expect(count.parentElement?.querySelectorAll(".toy-bot")).toHaveLength(4);
  });
});

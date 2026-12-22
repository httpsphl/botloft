import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { ApprovalCard, ApprovalOrigin, ChatItem } from "../../lib/protocol.gen";
import { FakePhone } from "../../phone/fake";
import { PhoneApp } from "../../phone/PhoneApp";
import { crewOpened, openBot, renderApp } from "../../test/app";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** Scout's request to run `git push`, working on `origin` when it asked. */
function asked(fake: FakeBotloft, botId: string, origin?: ApprovalOrigin): ChatItem {
  const item = fake.chat.ask(botId, "Bash", "git push", '{"command":"git push"}', "Sends it");
  if (origin && item.body.kind === "approval") {
    fake.chat.update(item.id, { ...item.body, origin });
  }
  return item;
}

async function openScout() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, scout };
}

const card = () => screen.getByRole("region", { name: "Scout asks to run a command" });

describe("what the agent was working on when it asked", () => {
  test("the owner's words go under the request, with whose they are on hover", async () => {
    const { fake, scout } = await openScout();
    act(() => {
      asked(fake, scout.id, { from: "owner", text: "Summarize the page", messageId: "msg_1" });
    });
    const line = within(card()).getByText("Working on your message: “Summarize the page”");
    expect(line.closest("p")?.getAttribute("title")).toBe(
      "Working on your message: “Summarize the page”\n" +
        "Botloft saw that Scout was working on this when it asked. Check that the request fits.",
    );
  });

  test("another agent is named with its words", async () => {
    const { fake, scout } = await openScout();
    act(() => {
      asked(fake, scout.id, { from: "task", name: "Writer", text: "Publish", messageId: "msg_1" });
    });
    expect(within(card()).getByText("Working on a task from Writer: “Publish”")).toBeDefined();
  });

  test("an agent that is gone, with no words, still says what it was", async () => {
    const { fake, scout } = await openScout();
    act(() => {
      asked(fake, scout.id, { from: "result", messageId: "msg_1" });
    });
    expect(within(card()).getByText("Working on a reply from another agent")).toBeDefined();
  });

  test("with nothing found, the card says nothing about it", async () => {
    const { fake, scout } = await openScout();
    act(() => {
      asked(fake, scout.id);
    });
    expect(within(card()).queryByText(/^Working on/)).toBeNull();
  });

  test("the home shows it too", async () => {
    const fake = new FakeBotloft();
    const scout = fake.addBot(fake.addCrew("Ops").id, "Scout");
    asked(fake, scout.id, { from: "routine", name: "Morning", text: "Check", messageId: "msg_1" });
    renderApp(fake);
    const box = await screen.findByRole("region", { name: "Needs you" });
    expect(await within(box).findByText("Working on the routine Morning: “Check”")).toBeDefined();
  });

  test("the phone shows all of it", () => {
    const phone = new FakePhone();
    const text = "Send the report to Pedro, with the numbers of May and June";
    const request: ApprovalCard = {
      approvalId: "apr_1",
      bot: { id: "bot_scout", name: "Scout", color: "#aabbcc" },
      crew: "Ops",
      createdAt: Date.now(),
      toolName: "Bash",
      summary: "git push",
      text: "git push",
      cut: false,
      atComputer: false,
      origin: { from: "owner", text, messageId: "msg_1" },
    };
    phone.add(request);
    render(<PhoneApp api={phone} />);
    const line = screen.getByText(`Working on your message: “${text}”`);
    expect(line.className).not.toContain("line-clamp");
  });
});

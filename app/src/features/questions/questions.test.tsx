import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, rail, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A crew "Ops" with @scout and @writer. */
function crew() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  const writer = fake.addBot(ops.id, "Writer", "Writes drafts");
  fake.setBotState(scout.id, "idle");
  fake.setBotState(writer.id, "idle");
  return { fake, scout, writer };
}

const home = () => within(rail()).getByRole("button", { name: "Home" });

describe("questions to the owner", () => {
  test("a question in the chat is answered with a ready answer", async () => {
    const { fake, scout } = crew();
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });

    act(() => {
      fake.chat.tool(scout.id, "mcp__botloft__ask_owner", { status: "done" });
      fake.questions.ask(scout.id, "Which **client** first?", ["Acme", "Globex"]);
    });
    const card = within(chat).getByRole("region", { name: "Scout asks" });
    expect(within(card).getByText("Scout asks")).toBeDefined();
    expect(within(card).getByText("client").tagName).toBe("STRONG");
    // The card stands for the call; no tool line repeats it.
    expect(within(chat).queryByText("Ask you a question")).toBeNull();
    expect(within(sidebar()).getByText("Question: Which client first?")).toBeDefined();

    fireEvent.click(within(card).getByRole("button", { name: "Globex" }));
    await within(chat).findByText("You answered");
    expect(fake.calls.at(-1)).toEqual({
      method: "questions.answer",
      params: { questionId: fake.questions.asked[0]?.question.id, answer: "Globex" },
    });
    const sent = fake.conversation.messages.at(-1);
    expect(sent?.body).toBe("Globex");
    expect(sent?.questionId).toBe(fake.questions.asked[0]?.question.id);
    expect(within(chat).queryByRole("region", { name: "Scout asks" })).toBeNull();
  });

  test("the card says what the agent would pick and does meanwhile, and teaches it", async () => {
    const { fake, scout } = crew();
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });
    act(() => {
      fake.questions.ask(
        scout.id,
        "Which tone for the posts?",
        ["Formal: like the website", "Informal: like a friend"],
        { recommended: "Informal: like a friend", meanwhile: "I go on with the pictures." },
      );
    });
    const card = within(chat).getByRole("region", { name: "Scout asks" });
    expect(within(card).getByText("I go on with the pictures.")).toBeDefined();
    const options = within(within(card).getByRole("group", { name: "Pick an answer" }));
    // The recommended one first, whatever the order it was asked in.
    const [first, second] = options.getAllByRole("button");
    expect(first?.getAttribute("aria-label")).toBe("Informal: like a friend (recommended)");
    expect(first?.textContent).toBe("Informallike a friendrecommended");
    expect(second?.getAttribute("aria-label")).toBe("Formal: like the website");

    // Nothing is taught unless the owner ticks it.
    const lesson = () => within(card).queryByLabelText(/^What Scout needs to know/);
    expect(lesson()).toBeNull();
    fireEvent.click(within(card).getByLabelText("Don't ask me this again"));
    fireEvent.change(lesson() as HTMLElement, { target: { value: " formal on LinkedIn " } });
    expect(within(card).getByRole("button", { name: "Answer and teach" })).toBeDefined();
    // Dismissing would throw the lesson away.
    expect(within(card).queryByRole("button", { name: "Dismiss" })).toBeNull();
    // Picking an option sends the lesson with it.
    fireEvent.click(first as HTMLElement);
    await within(chat).findByText("You answered and taught");
    expect(fake.calls.at(-1)).toEqual({
      method: "questions.answer",
      params: {
        questionId: fake.questions.asked[0]?.question.id,
        answer: "Informal: like a friend",
        lesson: "formal on LinkedIn",
      },
    });
    expect(within(chat).getByText("formal on LinkedIn")).toBeDefined();
  });

  test("the choices an agent wrote in its reply become buttons", async () => {
    const { fake, scout } = crew();
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });
    const choices = () => within(chat).queryByRole("group", { name: "Answer with a click" });
    act(() => {
      fake.chat.reply(scout.id, "I read it.\n\n1. **Keep** it\n2. Delete it\n\nWhich one?");
    });
    // Not while it still works.
    expect(choices()).toBeNull();
    act(() => {
      fake.chat.turn(scout.id);
    });
    fireEvent.click(within(choices() as HTMLElement).getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(choices()).toBeNull());
    const reply = fake.chat.items.find((item) => item.body.kind === "reply");
    expect(fake.calls.filter((call) => call.method === "messages.send").at(-1)?.params).toEqual({
      botId: scout.id,
      body: "Keep it",
      replyTo: reply?.id,
    });

    act(() => {
      fake.chat.reply(scout.id, "Kept. Should I tell the crew?");
      fake.chat.turn(scout.id);
    });
    fireEvent.click(within(choices() as HTMLElement).getByRole("button", { name: "No" }));
    await waitFor(() => expect(choices()).toBeNull());
    expect(fake.conversation.messages.at(-1)?.body).toBe("No");
  });

  test("the home gathers open questions, counts them and marks the taskbar", async () => {
    const { fake, scout, writer } = crew();
    const { host } = renderApp(fake);
    await crewOpened("Ops");
    // No count while nothing waits.
    expect(home().textContent).toBe("");
    expect(host.attention).toBe(false);

    act(() => {
      fake.questions.ask(scout.id, "Which client first?");
      fake.now += 1000;
      fake.questions.ask(writer.id, "Formal or casual?", ["Formal", "Casual"]);
    });
    expect(home().getAttribute("title")).toBe("2 things wait for you");
    await waitFor(() => expect(host.attention).toBe(true));

    fireEvent.click(home());
    const box = await screen.findByRole("region", { name: "Needs you" });
    const cards = await within(box).findAllByRole("region", { name: /asks$/ });
    // Oldest first, like the requests they sit with.
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Scout asks",
      "Writer asks",
    ]);
    // The name is on the line above each card, so the card's head does not repeat it.
    expect(within(cards[0] as HTMLElement).getByText("Question")).toBeDefined();
    expect(within(box).queryByText("Scout asks")).toBeNull();

    const field = within(box).getByLabelText("Your answer to Scout");
    fireEvent.change(field, { target: { value: "Acme, then Globex" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() =>
      expect(within(box).queryByRole("region", { name: "Scout asks" })).toBeNull(),
    );
    expect(fake.conversation.messages.at(-1)?.body).toBe("Acme, then Globex");
    expect(home().getAttribute("title")).toBe("1 thing waits for you");

    fireEvent.click(within(box).getByRole("button", { name: "Dismiss" }));
    await within(box).findByText("Nothing waits for you");
    expect(fake.questions.asked[1]?.question.status).toBe("dismissed");
    expect(fake.conversation.messages).toHaveLength(1);
    await waitFor(() => expect(host.attention).toBe(false));
  });

  test("a question on the home leads to its agent's chat", async () => {
    const { fake, scout } = crew();
    renderApp(fake);
    await crewOpened("Ops");
    act(() => {
      fake.questions.ask(scout.id, "Ship on Friday?");
    });
    fireEvent.click(home());
    const box = await screen.findByRole("region", { name: "Needs you" });
    fireEvent.click(await within(box).findByRole("button", { name: "Open the chat with Scout" }));
    const chat = await screen.findByRole("list", { name: "Messages" });
    expect(within(chat).getByRole("region", { name: "Scout asks" })).toBeDefined();
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
  });
});

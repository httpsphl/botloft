import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

/** A crew, the Maker, and the main assistant Juno with its chat open. */
async function withJuno() {
  const fake = new FakeBotloft();
  fake.addCrew("Ops");
  const maker = fake.maker.ensure();
  const juno = await fake.call("bots.create", { name: "Juno", role: "Helps", instructions: "" });
  await fake.call("assistants.setMain", { botId: juno.id });
  fake.setBotState(juno.id, "idle");
  renderApp(fake);
  await crewOpened("Ops");
  openBot("^Juno");
  await screen.findByRole("heading", { level: 1, name: "Juno" });
  return { fake, juno, maker };
}

/** "New conversation" in the chat's header, then one of the subjects. */
async function start(subject: RegExp) {
  const header = screen.getByRole("heading", { level: 1, name: "Juno" }).closest("header");
  fireEvent.click(within(header as HTMLElement).getByRole("button", { name: "New conversation" }));
  const dialog = await screen.findByRole("dialog", { name: "New conversation" });
  fireEvent.click(within(dialog).getByRole("button", { name: subject }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

const others = (fake: FakeBotloft, botId: string) =>
  fake.call("conversations.list", { botId }).then((list) => list.filter((each) => !each.main));

describe("the main assistant in the Maker's place (spec 49.9)", () => {
  test("with a main assistant, the Maker is out of the list", async () => {
    await withJuno();
    expect(within(sidebar()).queryByRole("button", { name: /^The Maker/ })).toBeNull();
    expect(within(sidebar()).getByRole("button", { name: /^Juno/ })).toBeTruthy();
  });

  test("a new conversation asks its subject, and one for building crews opens as the Maker's did", async () => {
    const { fake, juno } = await withJuno();
    await start(/Build crews/);
    expect(await screen.findByText("Tell me what you do, and I build your crews")).toBeTruthy();
    const made = await others(fake, juno.id);
    expect(made.map((each) => each.title)).toEqual(["Build crews"]);

    // The same subject again opens that conversation instead of another one.
    await start(/Agenda/);
    expect(await screen.findByText("Appointments, deadlines and reminders.")).toBeTruthy();
    await start(/Build crews/);
    await screen.findByText("Tell me what you do, and I build your crews");
    expect((await others(fake, juno.id)).map((each) => each.title).sort()).toEqual([
      "Agenda",
      "Build crews",
    ]);
  });

  test("a blank conversation has no name until it is used", async () => {
    const { fake, juno } = await withJuno();
    await start(/Blank conversation/);
    expect((await others(fake, juno.id)).map((each) => each.title)).toEqual([null]);
  });

  test("the owner's history goes to it, in the conversation it was brought from", async () => {
    const { fake, juno, maker } = await withJuno();
    await start(/Build crews/);
    fireEvent.click(await screen.findByRole("button", { name: /Bring my Claude Code history/ }));
    const dialog = await screen.findByRole("dialog", { name: "Bring your Claude Code history" });
    expect(await within(dialog).findByText(/makes a summary for Juno\./)).toBeTruthy();
    await within(dialog).findByText("C:\\work\\blog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make the summary" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Send to Juno" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const [crews] = await others(fake, juno.id);
    const sent = fake.conversation.messages.find(
      (each) => each.id === fake.imports.made[0]?.sentMessageId,
    );
    expect(sent?.toBotId).toBe(juno.id);
    const delivery = [...fake.conversation.deliveries.values()].find(
      (each) => each.messageId === sent?.id,
    );
    expect(delivery?.conversationId).toBe(crews?.id);
    expect(fake.conversation.messages.some((each) => each.toBotId === maker.id)).toBe(false);
  });
});

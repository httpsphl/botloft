import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { TRACK_TOOL } from "../../lib/fakeTrackers";
import { crewOpened, openBot, renderApp } from "../../test/app";

afterEach(cleanup);

const PRICE = {
  title: "Flight to Lisbon",
  kind: "watch",
  check: "Look at the fare for 12 March and tell me when it drops under 400.",
  schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "08:00" },
  timezone: "America/Sao_Paulo",
};

const CARD = "Chief wants to follow something for you";

async function openChief() {
  const fake = new FakeBotloft();
  const crew = await fake.call("crews.create", {
    name: "Office",
    lead: { name: "Chief", role: "Leads the crew", instructions: "Run the office" },
  });
  const chiefId = crew.leadBotId as string;
  fake.setBotState(chiefId, "idle");
  renderApp(fake);
  await crewOpened("Office");
  openBot("Chief");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, chiefId };
}

function ask(fake: FakeBotloft, botId: string, input: object) {
  act(() => {
    fake.chat.ask(botId, TRACK_TOOL, "Flight to Lisbon", JSON.stringify(input));
  });
  return screen.getByRole("region", { name: CARD });
}

const answer = (fake: FakeBotloft) =>
  fake.calls.find((call) => call.method === "approvals.answer")?.params;

const trackers = (fake: FakeBotloft) => [...fake.trackers.trackers.values()];

describe("an agent asking to follow something", () => {
  test("shows what it will check and follows it as asked", async () => {
    const { fake, chiefId } = await openChief();
    const card = ask(fake, chiefId, PRICE);
    expect((within(card).getByLabelText("What to follow") as HTMLInputElement).value).toBe(
      "Flight to Lisbon",
    );
    expect(within(card).getByText(/Each check uses your plan/)).toBeDefined();
    expect(within(card).getByRole("radio", { name: "Weekdays" })).toHaveProperty("checked", true);
    fireEvent.click(within(card).getByRole("button", { name: "Follow this" }));

    expect(await screen.findByText("You said yes: follow Flight to Lisbon")).toBeDefined();
    expect(answer(fake)).toEqual({ approvalId: expect.any(String), allow: true });
    expect(trackers(fake)).toMatchObject([
      { botId: chiefId, title: "Flight to Lisbon", kind: "watch", state: "active" },
    ]);
  });

  test("the owner can change the title before following", async () => {
    const { fake, chiefId } = await openChief();
    const card = ask(fake, chiefId, PRICE);
    fireEvent.change(within(card).getByLabelText("What to follow"), {
      target: { value: "Lisbon fare" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Follow this" }));

    expect(await screen.findByText("You said yes: follow Lisbon fare")).toBeDefined();
    const sent = JSON.parse(String((answer(fake) as { input?: string } | undefined)?.input));
    expect(sent).toMatchObject({ title: "Lisbon fare", kind: "watch", check: PRICE.check });
    expect(trackers(fake)).toMatchObject([{ title: "Lisbon fare" }]);
  });

  test("a no goes back with the owner's note and follows nothing", async () => {
    const { fake, chiefId } = await openChief();
    const card = ask(fake, chiefId, PRICE);
    fireEvent.change(within(card).getByPlaceholderText(/If you say no, tell Chief why/), {
      target: { value: "I will check myself" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Not now" }));

    expect(await screen.findByText("You said no: follow Flight to Lisbon")).toBeDefined();
    expect(answer(fake)).toMatchObject({ allow: false, note: "I will check myself" });
    expect(trackers(fake)).toEqual([]);
  });
});

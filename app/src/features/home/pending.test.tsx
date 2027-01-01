import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { Routine } from "../../lib/protocol.gen";
import { rail, renderApp } from "../../test/app";

// What the owner already saw lives in localStorage; each test starts unseen.
beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** A crew "Ops" with Scout, free. */
function crew() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  return { fake, scout };
}

const needsYou = () => screen.findByRole("region", { name: "Needs you" });
const homeButton = () => within(rail()).getByRole("button", { name: "Home" });

/** A routine of `botId` whose last run failed a moment ago. */
function failed(fake: FakeBotloft, botId: string, name: string): Routine {
  const routine = fake.routines.handlers()["routines.create"]({
    botId,
    name,
    prompt: "Check the inbox",
    schedule: { kind: "weekly", days: [1], time: "09:00" },
    timezone: "UTC",
  });
  const at = Date.now() - 1000;
  routine.lastRun = {
    id: fake.id("rrn"),
    routineId: routine.id,
    scheduledFor: at,
    status: "failed",
    reason: null,
    skippedCount: 0,
    nothingNew: false,
    waited: null,
    askedBy: null,
    cloud: false,
    messageId: null,
    createdAt: at,
    finishedAt: at,
    signal: null,
  };
  return routine;
}

describe("what waits on the home", () => {
  test("a routine that failed waits there, counted, until its agent is opened", async () => {
    const { fake, scout } = crew();
    failed(fake, scout.id, "Morning check");
    renderApp(fake);
    const box = await needsYou();
    const text = "Scout's routine “Morning check” failed";
    const line = (await within(box).findByText(text)).closest("li") as HTMLElement;
    // The home and its button on the rail say the same number.
    expect(screen.getByText("1 thing waits for you", { selector: "header p" })).toBeDefined();
    expect(homeButton().getAttribute("title")).toBe("1 thing waits for you");

    fireEvent.click(within(line).getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("list", { name: "Messages" })).toBeDefined();
    fireEvent.click(homeButton());
    await waitFor(() => expect(screen.queryByText(text)).toBeNull());
    expect(homeButton().getAttribute("title")).toBe("Home");
  });

  test("after five, the rest shows on See all", async () => {
    const { fake, scout } = crew();
    renderApp(fake);
    const box = await needsYou();
    act(() => {
      for (let n = 1; n <= 7; n += 1) {
        fake.questions.ask(scout.id, `Question ${n}?`);
        fake.now += 1000;
      }
    });
    expect(await within(box).findAllByRole("region", { name: "Scout asks" })).toHaveLength(5);
    expect(homeButton().getAttribute("title")).toBe("7 things wait for you");

    fireEvent.click(within(box).getByRole("button", { name: "See all (7)" }));
    expect(within(box).getAllByRole("region", { name: "Scout asks" })).toHaveLength(7);
    expect(within(box).queryByRole("button", { name: /^See all/ })).toBeNull();
  });
});

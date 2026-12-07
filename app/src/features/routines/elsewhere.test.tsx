import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { FakeBotloft } from "../../lib/fake";
import { setup, sharing, synced } from "../news/newsSetup";
import { elsewhereOf } from "../trackers/selectors";
import { BotRoutines } from "./RoutineList";

afterEach(cleanup);

/** A news routine for `botId`, set as its feed. */
async function withFeed(fake: FakeBotloft, botId: string) {
  const routine = await fake.call("routines.create", {
    botId,
    name: "News",
    prompt: "x",
    schedule: { kind: "manual" },
    timezone: "UTC",
  });
  fake.posts.seedFeed(botId, routine.id);
}

const follow = (fake: FakeBotloft, botId: string) =>
  fake.trackers.add({
    botId,
    title: "Parcel",
    kind: "watch",
    check: "Check the parcel",
    schedule: { kind: "interval", minutes: 60 },
  });

describe("the routines the Routines tab leaves out", () => {
  test("are said to be in Following, in News, in both or nowhere", async () => {
    const { fake, ana, leo } = await setup();
    const empty = await synced(fake);
    expect(elsewhereOf(empty.getState(), ana.id)).toBe("none");

    await withFeed(fake, ana.id);
    const news = await synced(fake);
    expect(elsewhereOf(news.getState(), ana.id)).toBe("news");

    follow(fake, ana.id);
    follow(fake, leo.id);
    const both = await synced(fake);
    expect(elsewhereOf(both.getState(), ana.id)).toBe("both");
    // Leo is not the main assistant: only what it follows is elsewhere.
    expect(elsewhereOf(both.getState(), leo.id)).toBe("following");
  });

  test("the tab with nothing listed still points to the other tabs", async () => {
    const { fake, ana, leo } = await setup();
    await withFeed(fake, ana.id);
    const store = await synced(fake);
    const Wrapper = sharing(fake, store);
    const { rerender } = render(<BotRoutines bot={ana} />, { wrapper: Wrapper });
    expect(screen.getByText("Ana has no routines yet.")).toBeTruthy();
    expect(screen.getByText(/also has a set time: that is in the News tab/)).toBeTruthy();

    rerender(<BotRoutines bot={leo} />);
    expect(screen.queryByText(/that is in the/)).toBeNull();
  });
});

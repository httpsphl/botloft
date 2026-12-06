import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import { FakeBotloft } from "../../lib/fake";
import { renderApp } from "../../test/app";
import {
  base,
  called,
  cleanAfterEach,
  following,
  HOUR,
  open,
  rowBox,
  titled,
} from "./followingSetup";
import { TRACKERS_PER_BOT } from "./selectors";

cleanAfterEach();

/** The titles of the list, top to bottom. */
function order(): string[] {
  const list = screen.getByRole("list", { name: "Things you follow" });
  return [...list.children].map((item) => item.querySelector("button")?.textContent ?? "");
}

/** Answers every `routines.runNow` with a run the daemon skipped. */
function skipRuns(fake: FakeBotloft, reason: "overlap" | "bot_paused") {
  const real = fake.call.bind(fake) as (...all: unknown[]) => Promise<unknown>;
  fake.call = (async (name: string, ...params: unknown[]) => {
    const answer = await real(name, ...params);
    return name === "routines.runNow"
      ? { ...(answer as object), status: "skipped", reason }
      : answer;
  }) as typeof fake.call;
}

describe("the Following tab: the edges (spec 49.4)", () => {
  test("the row opened to see what needed attention keeps its place until closed", async () => {
    const { fake } = await following((made, botId) => {
      made.trackers.add(base(botId, "Fresh", { status: "Moved", changedAt: made.now - HOUR }));
      made.trackers.add(
        base(botId, "Old news", {
          status: "Dropped",
          attention: true,
          changedAt: made.now - 5 * HOUR,
        }),
      );
    });
    await screen.findByRole("button", { name: /^Old news/ });
    expect(order()[0]).toContain("Old news");

    fireEvent.click(screen.getByRole("button", { name: /^Old news/ }));
    await waitFor(() => expect(titled(fake, "Old news")?.attention).toBe(false));
    await waitFor(() =>
      expect(within(rowBox(/^Old news/)).queryByText("Needs your attention")).toBeNull(),
    );
    expect(order()[0]).toContain("Old news");

    // Closed, it goes where an active one that changed five hours ago belongs.
    fireEvent.click(screen.getByRole("button", { name: /^Old news/ }));
    await waitFor(() => expect(order()[0]).toContain("Fresh"));
  });

  test("an agent that is no longer the main one keeps the tab, without asking for more", async () => {
    const fake = new FakeBotloft();
    fake.addBot(fake.addCrew("Site").id, "Scout");
    const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
    const leo = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
    await fake.call("assistants.setMain", { botId: ana.id });
    fake.trackers.add(base(ana.id, "Parcel", { status: "On the way" }));
    await fake.call("assistants.setMain", { botId: leo.id });
    renderApp(fake);

    await open("Ana");
    expect(screen.queryByRole("tab", { name: "Ideas" })).toBeNull();
    // Its routine stays out of the Routines tab, since it is managed here.
    expect(screen.getByRole("tab", { name: "Routines" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("tab", { name: "Following (1)" }));
    expect(await screen.findByRole("button", { name: /^Parcel/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Follow something new" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Set a goal" })).toBeNull();

    await open("Leo");
    fireEvent.click(await screen.findByRole("tab", { name: "Following" }));
    expect(await screen.findByRole("button", { name: "Follow something new" })).toBeTruthy();
  });

  test("the tab goes with the last thing an agent that is not the main one followed", async () => {
    const fake = new FakeBotloft();
    const ana = await fake.call("bots.create", { name: "Ana", role: "", instructions: "" });
    const leo = await fake.call("bots.create", { name: "Leo", role: "", instructions: "" });
    await fake.call("assistants.setMain", { botId: ana.id });
    const parcel = fake.trackers.add(base(ana.id, "Parcel", { state: "done" }));
    await fake.call("assistants.setMain", { botId: leo.id });
    renderApp(fake);

    await open("Ana");
    fireEvent.click(await screen.findByRole("tab", { name: "Following" }));
    await screen.findByRole("button", { name: /^Parcel/ });
    await act(async () => {
      await fake.call("trackers.archive", { trackerId: parcel.id });
    });
    await waitFor(() => expect(screen.queryByRole("tab", { name: /^Following/ })).toBeNull());
    // The chat takes the place of the tab that left.
    expect(screen.getByRole("tab", { name: "Chat", selected: true })).toBeTruthy();
  });

  test("with the most an agent may follow, an ended one cannot be taken up again", async () => {
    await following((made, botId) => {
      for (let index = 1; index <= TRACKERS_PER_BOT; index += 1) {
        made.trackers.add(base(botId, `Thing ${index}`));
      }
      made.trackers.add(base(botId, "Old goal", { kind: "goal", state: "done" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Old goal/ }));
    const box = within(rowBox(/^Old goal/));
    const resume = (await box.findByRole("button", { name: "Resume" })) as HTMLButtonElement;
    expect(resume.disabled).toBe(true);
    expect(box.getByText(en.trackers.actions.full("Ana", TRACKERS_PER_BOT))).toBeTruthy();
  });

  test("an ended one below the limit can be taken up again, with no hint", async () => {
    await following((made, botId) => {
      made.trackers.add(base(botId, "Old goal", { kind: "goal", state: "done" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Old goal/ }));
    const box = within(rowBox(/^Old goal/));
    const resume = (await box.findByRole("button", { name: "Resume" })) as HTMLButtonElement;
    expect(resume.disabled).toBe(false);
    expect(box.queryByText(/already follows/)).toBeNull();
  });

  test("Check now on a check still running says so, not that one started", async () => {
    const { fake } = await following((made, botId) => {
      made.trackers.add(base(botId, "Parcel", { status: "On the way" }));
    });
    skipRuns(fake, "overlap");
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fireEvent.click(await within(rowBox(/^Parcel/)).findByRole("button", { name: "Check now" }));
    expect(await screen.findByText(en.trackers.actions.checking("Ana"))).toBeTruthy();
    expect(screen.queryByText(en.trackers.actions.checkStarted("Ana"))).toBeNull();
    expect(called(fake, "routines.runNow")).toHaveLength(1);
  });

  test("Check now that did not start for another reason says to try again", async () => {
    const { fake } = await following((made, botId) => {
      made.trackers.add(base(botId, "Parcel", { status: "On the way" }));
    });
    skipRuns(fake, "bot_paused");
    fireEvent.click(await screen.findByRole("button", { name: /^Parcel/ }));
    fireEvent.click(await within(rowBox(/^Parcel/)).findByRole("button", { name: "Check now" }));
    expect(await screen.findByText(en.trackers.actions.notStarted)).toBeTruthy();
    expect(screen.queryByText(en.trackers.actions.checkStarted("Ana"))).toBeNull();
  });

  test("a change to its routine reaches the row: a new name, a pause", async () => {
    const { fake } = await following((made, botId) => {
      made.trackers.add(base(botId, "Parcel", { status: "On the way" }));
    });
    await screen.findByRole("button", { name: /^Parcel/ });
    const routineId = titled(fake, "Parcel")?.routineId ?? "";
    await act(async () => {
      await fake.call("routines.update", { routineId, name: "Parcel from Lisbon" });
    });
    expect(await screen.findByRole("button", { name: /^Parcel from Lisbon/ })).toBeTruthy();
    await act(async () => {
      await fake.call("routines.setEnabled", { routineId, enabled: false });
    });
    expect(await within(rowBox(/^Parcel from Lisbon/)).findByText(/Paused/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Following (1)" })).toBeTruthy();
  });
});

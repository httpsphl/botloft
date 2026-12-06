import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { FakeBotloft } from "../../lib/fake";
import { type RoutineRun, RpcErrorCode } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { called, cleanAfterEach, newsOf, openAgent, setupApp } from "./newsScreens";

cleanAfterEach();

const block = () => screen.findByRole("region", { name: "News from Ana" });

/** A news routine for the main assistant, as the daemon holds it. */
async function running(fake: FakeBotloft, ana: string, prompt = "Tell me the news") {
  const routine = await fake.call("routines.create", {
    botId: ana,
    name: "News",
    prompt,
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "08:00" },
    timezone: "UTC",
  });
  fake.posts.seedFeed(ana, routine.id);
  return routine;
}

/** The daemon answers `routines.runNow` with a run that did not start. */
function skipRuns(fake: FakeBotloft, reason: string) {
  const real = fake.call.bind(fake);
  fake.call = (async (name: string, ...params: unknown[]) => {
    const answer = await (real as (...all: unknown[]) => Promise<RoutineRun>)(name, ...params);
    return name === "routines.runNow" ? { ...answer, status: "skipped", reason } : answer;
  }) as typeof fake.call;
}

describe("asking for news", () => {
  test("a quiet card, then a dialog that starts the routine with the exact request", async () => {
    const { fake, ana } = await newsOf("Ana");
    expect(await screen.findByText(/can write here, at a time you choose/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask for news" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask for news" });
    const request = within(dialog).getByRole("textbox") as HTMLTextAreaElement;
    expect(request.value).toMatch(/worth my attention/);
    // The keyboard starts in the request, not on the button behind the dialog.
    expect(document.activeElement).toBe(request);
    expect(within(dialog).getByText(/uses a little of your plan/)).toBeTruthy();
    const time = within(dialog).getByLabelText("Every day at") as HTMLInputElement;
    expect(time.value).toBe("08:00");
    fireEvent.change(time, { target: { value: "07:15" } });
    fireEvent.change(request, { target: { value: "Only what I should not forget" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));

    await waitFor(() => expect(called(fake, "posts.startFeed")).toHaveLength(1));
    expect(called(fake, "posts.startFeed")[0]?.params).toEqual({
      botId: ana.id,
      name: "News",
      prompt: "Only what I should not forget",
      schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "07:15" },
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    });
    // The card gives way to the block.
    expect(await block()).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask for news" })).toBeNull();
  });

  test("a refusal shows what failed and keeps the dialog open", async () => {
    const { fake } = await newsOf("Ana");
    fireEvent.click(await screen.findByRole("button", { name: "Ask for news" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask for news" });
    fake.failNext("posts.startFeed", new RpcError(RpcErrorCode.validation, "bad time"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    expect(await screen.findByText(/Could not ask for news/)).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Ask for news" })).toBeTruthy();
  });

  test("when the daemon already has one the app did not know of, the block becomes that one's", async () => {
    const { fake, ana } = await newsOf("Ana");
    await screen.findByRole("button", { name: "Ask for news" });
    await running(fake, ana.id, "The one already there");
    fireEvent.click(screen.getByRole("button", { name: "Ask for news" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask for news" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    expect(await screen.findByText(/Could not ask for news/)).toBeTruthy();
    expect(within(await block()).getByText("The one already there")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("Start gives the keyboard to the new block's switch", async () => {
    await newsOf("Ana");
    fireEvent.click(await screen.findByRole("button", { name: "Ask for news" }));
    const dialog = await screen.findByRole("dialog", { name: "Ask for news" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    const toggle = within(await block()).getByRole("switch", { name: "Write news" });
    await waitFor(() => expect(document.activeElement).toBe(toggle));
  });

  test("a routine named but not in the app yet shows no card at all", async () => {
    const { fake, ana } = await newsOf("Ana");
    await screen.findByRole("button", { name: "Ask for news" });
    // The daemon names one before the app has heard of that routine.
    const real = fake.call.bind(fake);
    fake.call = ((name: string, ...params: unknown[]) =>
      name === "posts.feed"
        ? Promise.resolve({ routineId: "rtn_unknown" })
        : (real as (...all: unknown[]) => unknown)(name, ...params)) as typeof fake.call;
    await act(() => fake.call("assistants.setMain", { botId: ana.id }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Ask for news" })).toBeNull());
    expect(screen.queryByRole("region", { name: "News from Ana" })).toBeNull();
  });
});

describe("the news routine", () => {
  test("says when it writes and what was asked, and the switch turns it off and on", async () => {
    const { fake } = await newsOf("Ana", async (made, ana) => {
      await running(made, ana);
    });
    const card = within(await block());
    expect(card.getByText(/Writes: Every day at/)).toBeTruthy();
    expect(card.getByText(/Next:/)).toBeTruthy();
    expect(card.getByText("Tell me the news")).toBeTruthy();

    fireEvent.click(card.getByRole("switch", { name: "Write news" }));
    // Off, it still says when it writes.
    await waitFor(() =>
      expect(card.getByText(/Writes: Every day at .* · Turned off/)).toBeTruthy(),
    );
    expect(called(fake, "routines.setEnabled").at(-1)?.params).toMatchObject({ enabled: false });
    expect(card.getByRole("switch", { name: "Write news" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(card.queryByText(/Next:/)).toBeNull();
    fireEvent.click(card.getByRole("switch", { name: "Write news" }));
    await waitFor(() => expect(card.getByText(/Writes: Every day at/)).toBeTruthy());
    expect(called(fake, "routines.setEnabled").at(-1)?.params).toMatchObject({ enabled: true });
  });

  test("a long request is folded until the owner opens it", async () => {
    await newsOf("Ana", async (made, ana) => {
      await running(made, ana, "x".repeat(300));
    });
    const card = within(await block());
    fireEvent.click(card.getByRole("button", { name: "Show more" }));
    expect(card.getByRole("button", { name: "Show less" })).toBeTruthy();
  });

  test("Change the request opens the routine's editor", async () => {
    await newsOf("Ana", async (made, ana) => {
      await running(made, ana);
    });
    fireEvent.click(within(await block()).getByRole("button", { name: "Change the request" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit News" });
    // Only schedules with a time of their own: the others would stop the news.
    expect(within(dialog).getByText("Every day")).toBeTruthy();
    for (const gone of ["Once", "When I click", "When an agent signals"]) {
      expect(within(dialog).queryByText(gone)).toBeNull();
    }
  });

  test("Write now runs the routine and says so", async () => {
    const { fake } = await newsOf("Ana", async (made, ana) => {
      await running(made, ana);
    });
    fireEvent.click(within(await block()).getByRole("button", { name: "Write now" }));
    expect(
      await screen.findByText("Ana is writing now. What it finds will show here."),
    ).toBeTruthy();
    expect(called(fake, "routines.runNow")).toHaveLength(1);
  });

  test("Write now says when it is already writing, and when it did not start", async () => {
    const { fake } = await newsOf("Ana", async (made, ana) => {
      await running(made, ana);
    });
    skipRuns(fake, "overlap");
    fireEvent.click(within(await block()).getByRole("button", { name: "Write now" }));
    expect(await screen.findByText("Ana is already writing.")).toBeTruthy();

    skipRuns(fake, "paused");
    fireEvent.click(within(await block()).getByRole("button", { name: "Write now" }));
    expect(await screen.findByText(/did not start just now/)).toBeTruthy();
  });
});

describe("the routine in the Routines tab", () => {
  test("is left out while the agent is the main one and listed when it is not", async () => {
    const { fake, leo } = await setupApp(async (made, ana) => {
      await running(made, ana);
    });
    await openAgent("Ana");
    fireEvent.click(await screen.findByRole("tab", { name: /^Routines/ }));
    const panel = within(await screen.findByRole("tabpanel"));
    expect(panel.queryByText("News")).toBeNull();
    expect(screen.getByRole("tab", { name: "Routines" })).toBeTruthy();

    await fake.call("assistants.setMain", { botId: leo.id });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Routines (1)" })).toBeTruthy());
    expect(within(screen.getByRole("tabpanel")).getByText("News")).toBeTruthy();
  });
});

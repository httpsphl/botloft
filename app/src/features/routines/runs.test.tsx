// The list of a routine's runs (spec 20.9): who asked for each, running one
// again and opening its part of the chat, from there and from the home.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { t } from "../../i18n";
import { RpcError } from "../../lib/api";
import { FakeBotloft } from "../../lib/fake";
import { type Routine, type RoutineRun, RpcErrorCode } from "../../lib/protocol.gen";
import type { Method } from "../../lib/rpcTypes";
import { crewOpened, openBot, rail, renderApp } from "../../test/app";
import { askedText } from "./RunRow";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const HOUR = 3_600_000;

function setup() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const scout = fake.addBot(crew.id, "Scout", "Finds sources");
  const analyst = fake.addBot(crew.id, "Analyst", "Counts");
  fake.setBotState(scout.id, "idle");
  const routine = fake.routines.handlers()["routines.create"]({
    botId: scout.id,
    name: "Morning summary",
    prompt: "Summarize",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
    timezone: "UTC",
  });
  return { fake, scout, analyst, routine };
}

function ran(fake: FakeBotloft, routine: Routine, fields: Partial<RoutineRun>): RoutineRun {
  const at = Date.now() - 1000;
  const run: RoutineRun = {
    id: fake.id("rrn"),
    routineId: routine.id,
    scheduledFor: at,
    status: "done",
    reason: null,
    skippedCount: 0,
    nothingNew: false,
    waited: null,
    askedBy: "schedule",
    cloud: false,
    messageId: null,
    createdAt: at,
    finishedAt: at,
    signal: null,
    ...fields,
  };
  fake.routines.runs.push(run);
  routine.lastRun = run;
  return run;
}

/** The list, opened from the line that says how the last run went. */
async function openRuns(last: string) {
  await crewOpened("Ops");
  fireEvent.click(screen.getByRole("button", { name: "Routines" }));
  fireEvent.click(await screen.findByRole("button", { name: last }));
  const dialog = screen.getByRole("dialog", { name: "Runs of Morning summary" });
  await within(dialog).findAllByRole("listitem");
  return dialog;
}

const rowsOf = (dialog: HTMLElement) => within(dialog).getAllByRole("listitem");
const ranAgain = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "routines.runAgain");

describe("a routine's runs", () => {
  test("say who asked for each", async () => {
    const { fake, analyst, routine } = setup();
    ran(fake, routine, { askedBy: null });
    ran(fake, routine, { status: "skipped", reason: "missed", skippedCount: 1 });
    ran(fake, routine, {
      askedBy: "signal",
      cloud: false,
      signal: { name: "ready", fromBotId: analyst.id, note: "in shared/report.md" },
    });
    ran(fake, routine, { askedBy: "owner" });
    ran(fake, routine, {});
    renderApp(fake);
    const rows = rowsOf(await openRuns("Last run went fine"));
    expect(rows.map((row) => [...row.querySelectorAll("p")].map((p) => p.textContent))).toEqual([
      ["At its set time"],
      ["You asked"],
      ["Signal from Analyst", "“in shared/report.md”"],
      // The line above says the computer was off.
      [],
      // From before it was kept.
      [],
    ]);
  });

  test("the last one that failed offers to run again, and the new one shows as it goes", async () => {
    const { fake, routine } = setup();
    ran(fake, routine, {});
    const failed = ran(fake, routine, { status: "failed" });
    renderApp(fake);
    const dialog = await openRuns("Last run failed");
    const again = within(rowsOf(dialog)[0] as HTMLElement).getByText("Run again");
    fireEvent.click(again);
    await waitFor(() => expect(rowsOf(dialog)).toHaveLength(3));
    expect(ranAgain(fake)[0]?.params).toEqual({ runId: failed.id });
    const [first] = rowsOf(dialog);
    expect(first?.textContent).toContain("Running");
    expect(first?.textContent).toContain("You asked");
    // Another would only be skipped while this one runs.
    for (const button of within(dialog).getAllByRole("button", { name: "Run again" })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }

    const run = fake.routines.runs.at(-1) as RoutineRun;
    const done = { ...run, status: "done" as const, finishedAt: fake.now };
    act(() => fake.emit({ name: "routine.run", params: done }));
    expect(rowsOf(dialog)).toHaveLength(3);
    expect(rowsOf(dialog)[0]?.textContent).toContain("Went fine");
  });

  test("a run opens its part of the chat, from the agent's own Routines tab too", async () => {
    const { fake, routine } = setup();
    fake.routines.handlers()["routines.runNow"]({ routineId: routine.id });
    const run = fake.routines.runs[0] as RoutineRun;
    Object.assign(run, { status: "done", finishedAt: fake.now });
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    fireEvent.click(await screen.findByRole("tab", { name: /Routines/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Last run went fine" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open the chat" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("tab", { name: "Chat" }).getAttribute("aria-selected")).toBe("true");
    const item = fake.chat.items.find(({ body }) => body.kind === "inbound");
    const read = fake.calls.filter((call) => call.method === "chat.history").at(-1);
    expect(read?.params).toMatchObject({ until: item?.id });
  });

  test("an agent's wait is not run again", async () => {
    const { fake, routine } = setup();
    const on = { what: "file" as const, path: "report.pdf" };
    routine.schedule = { kind: "wait", on, until: Date.now() + HOUR };
    ran(fake, routine, { askedBy: "wait", waited: "happened" });
    renderApp(fake);
    const dialog = await openRuns("Last run went fine");
    expect(within(dialog).getByText("What it waited for happened")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Run again" })).toBeNull();
  });

  test("a run that ends while the list is being read is not shown as running", async () => {
    const { fake, routine } = setup();
    const run = ran(fake, routine, { status: "queued", finishedAt: null });
    const call = fake.call.bind(fake);
    let answer = () => {};
    vi.spyOn(fake, "call").mockImplementation((async (method: Method, params: never) => {
      const result = await call(method, params);
      if (method === "routines.runs") {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
      }
      return result;
    }) as typeof fake.call);
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    fireEvent.click(await screen.findByRole("button", { name: "Running now" }));
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fake.emit({ name: "routine.run", params: { ...run, status: "done" } });
    });
    expect(within(dialog).queryByRole("listitem")).toBeNull();
    await act(async () => answer());
    expect(rowsOf(dialog).map((row) => row.querySelector("span")?.textContent)).toEqual([
      "Went fine",
    ]);
  });

  test("two quick clicks ask for one run", async () => {
    const { fake, routine } = setup();
    routine.overlap = "queue";
    ran(fake, routine, { status: "failed" });
    renderApp(fake);
    const dialog = await openRuns("Last run failed");
    const again = within(rowsOf(dialog)[0] as HTMLElement).getByText("Run again");
    fireEvent.click(again);
    fireEvent.click(again);
    await waitFor(() => expect(rowsOf(dialog)).toHaveLength(2));
    expect(ranAgain(fake)).toHaveLength(1);
    // With one running, another waits its turn; with two, it would be skipped.
    const others = () =>
      within(dialog).getAllByRole("button", { name: "Run again" }) as HTMLButtonElement[];
    await waitFor(() => expect(others().every((button) => !button.disabled)).toBe(true));
    fireEvent.click(others()[0] as HTMLElement);
    await waitFor(() => expect(rowsOf(dialog)).toHaveLength(3));
    await waitFor(() => expect(others().every((button) => button.disabled)).toBe(true));
    expect(ranAgain(fake)).toHaveLength(2);
  });

  test("a part of the chat that was deleted says so and leaves the list open", async () => {
    const { fake, routine } = setup();
    ran(fake, routine, { messageId: "msg_gone" });
    renderApp(fake);
    const dialog = await openRuns("Last run went fine");
    fireEvent.click(within(dialog).getByRole("button", { name: "Open the chat" }));
    expect(await screen.findByText("That part of the chat no longer exists.")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBe(dialog);
  });

  test("a list that could not be read can be tried again", async () => {
    const { fake, routine } = setup();
    ran(fake, routine, {});
    fake.failNext("routines.runs", new RpcError(RpcErrorCode.internalError, "disk"));
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    fireEvent.click(await screen.findByRole("button", { name: "Last run went fine" }));
    expect(await screen.findByText("Could not read the runs")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("At its set time")).toBeTruthy();
  });
});

describe("a routine that failed, on the home", () => {
  async function failedLine(prepare?: (fake: FakeBotloft, routine: Routine) => void) {
    const { fake, routine } = setup();
    const run = ran(fake, routine, { status: "failed" });
    prepare?.(fake, routine);
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(within(rail()).getByRole("button", { name: "Home" }));
    const text = await screen.findByText("Scout's routine “Morning summary” failed");
    return { fake, run, line: text.closest("li") as HTMLElement };
  }

  test("runs again from there and leaves", async () => {
    const { fake, run, line } = await failedLine();
    const again = within(line).getByRole("button", { name: "Run again" });
    fireEvent.click(again);
    fireEvent.click(again);
    await waitFor(() => expect(line.isConnected).toBe(false));
    expect(ranAgain(fake).map((call) => call.params)).toEqual([{ runId: run.id }]);
  });

  test("an agent's wait that failed is only opened", async () => {
    const { line } = await failedLine((_, routine) => {
      const on = { what: "file" as const, path: "report.pdf" };
      routine.schedule = { kind: "wait", on, until: Date.now() + HOUR };
    });
    expect(within(line).getByRole("button", { name: "Open" })).toBeTruthy();
    expect(within(line).queryByRole("button", { name: "Run again" })).toBeNull();
  });

  test("opens the chat where it failed", async () => {
    const { fake, line } = await failedLine((fake, routine) => {
      fake.routines.handlers()["routines.runNow"]({ routineId: routine.id });
      const run = fake.routines.runs.at(-1) as RoutineRun;
      routine.lastRun = { ...run, status: "failed", finishedAt: fake.now };
    });
    fireEvent.click(within(line).getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Scout" })).toBeTruthy();
    const item = fake.chat.items.find(({ body }) => body.kind === "inbound");
    const read = fake.calls.filter((call) => call.method === "chat.history").at(-1);
    expect(item).toBeTruthy();
    expect(read?.params).toMatchObject({ until: item?.id });
  });

  test("opens the agent, and says why, when that part of the chat is gone", async () => {
    const { line } = await failedLine((fake, routine) => {
      ran(fake, routine, { status: "failed", messageId: "msg_gone" });
    });
    fireEvent.click(within(line).getByRole("button", { name: "Open" }));
    expect(await screen.findByText("That part of the chat no longer exists.")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: "Scout" })).toBeTruthy();
  });
});

test("a late run says when it ran, and a wait how it ended", () => {
  const words = t().routines.runs.asked;
  const { fake, routine } = setup();
  const now = Date.now();
  const late = ran(fake, routine, { scheduledFor: now - 5 * HOUR, createdAt: now });
  expect(askedText(late, null, words)).toMatch(/^Late \(.+\): the computer was off$/);
  const wait = ran(fake, routine, { askedBy: "wait", waited: "timed_out" });
  expect(askedText(wait, null, words)).toBe("The wait ran out of time");
  expect(askedText({ ...wait, waited: "happened" }, null, words)).toBe(
    "What it waited for happened",
  );
  const signal = { name: "ready", fromBotId: null, note: null };
  expect(askedText({ ...late, askedBy: "owner", signal }, "Analyst", words)).toBe(
    "You asked, with the signal from Analyst",
  );
});

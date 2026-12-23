import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { BackgroundTask } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";
import { waitOf } from "../chat/waitStep";
import { matchesFilter } from "../crews/stateFilter";
import { stateView } from "./BotStateBadge";
import { moodOf } from "./mascotMood";
import { countdown, standbyOf, type Waits } from "./standby";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const task = (taskId: string, changes: Partial<BackgroundTask> = {}): BackgroundTask => ({
  taskId,
  kind: "command",
  description: "",
  seenAt: 1000,
  until: null,
  ...changes,
});

describe("what an agent waits for", () => {
  test("only a free agent with something running waits", () => {
    const background = [task("b1")];
    expect(standbyOf({ state: "idle", paused: false, background })?.task.taskId).toBe("b1");
    expect(standbyOf({ state: "idle", paused: false, background: [] })).toBeNull();
    expect(standbyOf({ state: "idle", paused: false })).toBeNull();
    // At work it says what it does; held, nothing brings it back.
    expect(standbyOf({ state: "busy", paused: false, background })).toBeNull();
    expect(standbyOf({ state: "idle", paused: true, background })).toBeNull();
    expect(standbyOf({ state: "idle", paused: false, background }, true)).toBeNull();
  });

  test("the wait due first leads; with none, what it left running last", () => {
    const server = task("server", { seenAt: 1000 });
    const build = task("build", { seenAt: 5000 });
    const long = task("long", { seenAt: 6000, until: 90_000 });
    const short = task("short", { seenAt: 7000, until: 20_000 });
    expect(standbyOf({ state: "idle", paused: false, background: [server, build] })).toEqual({
      task: build,
      until: null,
    });
    expect(
      standbyOf({ state: "idle", paused: false, background: [server, long, short, build] }),
    ).toEqual({ task: short, until: 20_000 });
  });

  test("what is left counts in whole seconds", () => {
    expect(countdown(11_400)).toBe("12 s");
    expect(countdown(1000)).toBe("1 s");
    // Never "0 s": while it shows, some of the wait is left.
    expect(countdown(120)).toBe("1 s");
    expect(countdown(60_000)).toBe("1 min");
    expect(countdown(80_000)).toBe("1 min 20 s");
  });

  test("its mascot stays up, and only a wait that says how long is a state", () => {
    const untimed: Waits = { state: "idle", paused: false, background: [task("b1")] };
    const timed: Waits = { ...untimed, background: [task("b2", { until: 9000 })] };
    expect(moodOf({ state: "idle", paused: false, background: [] })).toBe("idle");
    expect(moodOf(untimed)).toBe("awake");
    expect(moodOf(timed)).toBe("awake");
    expect(moodOf({ ...timed, paused: true })).toBe("sleeping");
    expect(stateView(timed).label).toBe("Waiting");
    expect(stateView(timed).icon).not.toBeNull();
    // A preview server may run all day: the agent is free meanwhile.
    expect(stateView(untimed).icon).toBeNull();
  });

  test("the list's working filter keeps one that waits a few seconds", () => {
    const fake = new FakeBotloft();
    const bot = fake.addBot(fake.addCrew("Ops").id, "Scout", "Finds sources");
    const free = { ...bot, state: "idle" as const, background: [] };
    const timed = { ...free, background: [task("b1", { until: 9000 })] };
    const untimed = { ...free, background: [task("b2")] };
    expect(matchesFilter("working", timed, false)).toBe(true);
    expect(matchesFilter("working", untimed, false)).toBe(false);
    expect(matchesFilter("working", free, false)).toBe(false);
  });

  test("a wait that failed did not last its length", () => {
    expect(waitOf({ waitMs: 10_000, status: "running" })).toBe(10_000);
    expect(waitOf({ waitMs: 10_000, status: "done" })).toBe(10_000);
    // Stopped by the owner, or denied.
    expect(waitOf({ waitMs: 10_000, status: "failed" })).toBeNull();
    expect(waitOf({ waitMs: null, status: "running" })).toBeNull();
  });
});

describe("an agent that waits (spec 7.11)", () => {
  test("says so in the list, stays up, counts down in its chat and goes on", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    fake.setBotState(scout.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });
    const row = within(sidebar()).getByRole("button", { name: /Scout/ });
    expect(row.querySelector('[data-mood="idle"]')).not.toBeNull();

    // Only the clock is held: the page's own timers go on.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    act(() => {
      fake.chat.reply(scout.id, "I am waiting for the page to load.");
      fake.chat.turn(scout.id);
      fake.setBackground(scout.id, [
        task("b1", { description: "Wait for the page", until: Date.now() + 12_000 }),
      ]);
    });

    expect(within(row).getByText("Waiting")).toBeDefined();
    expect(row.querySelector('[data-mood="awake"]')).not.toBeNull();
    const line = within(chat).getByRole("status", { name: "Waiting. Scout goes on by itself" });
    expect(within(line).getByText("Waiting 12 s")).toBeDefined();
    expect(line.getAttribute("title")).toBe("Wait for the page");

    act(() => vi.advanceTimersByTime(5000));
    expect(within(line).getByText("Waiting 7 s")).toBeDefined();
    // The time is up before Claude Code says so: no "0 s", it still waits.
    act(() => vi.advanceTimersByTime(8000));
    expect(within(line).getByText("Waiting")).toBeDefined();

    act(() => {
      fake.setBackground(scout.id, []);
      fake.setBotState(scout.id, "busy");
    });
    expect(within(chat).queryByRole("status", { name: /Waiting/ })).toBeNull();
    expect(within(row).queryByText("Waiting")).toBeNull();
    expect(row.querySelector('[data-mood="working"]')).not.toBeNull();
  });

  test("the choices of a question come before the waiting line", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    fake.setBotState(scout.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });

    act(() => {
      fake.chat.reply(scout.id, "Which tone do you want for the posts?\n\n1. Formal\n2. Informal");
      fake.chat.turn(scout.id);
      fake.setBackground(scout.id, [task("b1", { description: "Dev server" })]);
    });
    const choices = within(chat).getByRole("group", { name: "Answer with a click" });
    const line = within(chat).getByRole("status", { name: /Scout goes on when it ends$/ });
    // The choices belong to the reply right above them.
    expect(choices.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  test("a step of a turn that only waits says so and counts down", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    fake.setBotState(scout.id, "busy");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });

    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    let step = null as ReturnType<typeof fake.chat.tool> | null;
    act(() => {
      step = fake.chat.tool(scout.id, "Bash", {
        summary: "sleep 10",
        explanation: "Give the page a moment",
        waitMs: 10_000,
      });
    });
    // Not "Run a command", which could be anything.
    expect(within(chat).getByText("Waiting 10 s")).toBeDefined();
    expect(within(chat).queryByText("Run a command")).toBeNull();
    expect(within(chat).getByText("Give the page a moment")).toBeDefined();
    act(() => vi.advanceTimersByTime(4000));
    expect(within(chat).getByText("Waiting 6 s")).toBeDefined();

    // Over, with the agent still thinking of its next step: it waits no more.
    act(() => {
      fake.chat.finish(step as NonNullable<typeof step>, "");
    });
    expect(within(chat).queryByText(/^Waiting/)).toBeNull();
    expect(within(chat).getByText("Run a command")).toBeDefined();
    act(() => vi.advanceTimersByTime(8000));
    expect(within(chat).queryByText(/^Waiting/)).toBeNull();

    act(() => {
      fake.chat.turn(scout.id);
      fake.setBotState(scout.id, "idle");
    });
    // Its whole length once the turn is over, not what was left.
    expect(within(chat).getByText("Waited 10 s")).toBeDefined();
  });

  test("something left running with no time says since when, and promises no end", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    fake.setBotState(scout.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });
    const seenAt = new Date(2026, 11, 18, 14, 32).getTime();
    act(() => {
      fake.setBackground(scout.id, [task("b1", { description: "Serve the preview", seenAt })]);
    });

    const line = within(chat).getByRole("status", { name: /A command is running/ });
    expect(within(line).getByText("A command is running")).toBeDefined();
    expect(within(line).getByText(/Scout goes on when it ends/)).toBeDefined();
    // In the list it is a free agent, awake.
    const row = within(sidebar()).getByRole("button", { name: /Scout/ });
    expect(within(row).queryByText("Waiting")).toBeNull();
    expect(row.querySelector('[data-mood="awake"]')).not.toBeNull();
  });

  test("an engine that does not bring the agent back promises nothing", async () => {
    const fake = new FakeBotloft();
    const ops = fake.addCrew("Ops");
    const scout = fake.addBot(ops.id, "Scout", "Finds sources");
    fake.bot(scout.id).agent = "codex";
    fake.setBotState(scout.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Scout");
    const chat = await screen.findByRole("list", { name: "Messages" });
    act(() => {
      fake.setBackground(scout.id, [task("b1", { description: "Serve the preview" })]);
    });
    const line = within(chat).getByRole("status", { name: /A command is running/ });
    expect(within(line).getByText(/^since /)).toBeDefined();
    expect(within(line).queryByText(/goes on/)).toBeNull();
  });
});

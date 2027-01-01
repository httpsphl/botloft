// A routine in Claude's cloud (spec 54.6, 54.7): choosing it, what the owner
// sees before anything leaves, its row, and the result in the chat.

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { en } from "../../../i18n/en";
import { FakeBotloft } from "../../../lib/fake";
import { FakeHost } from "../../../lib/fakeHost";
import type { Routine, RoutineRun } from "../../../lib/protocol.gen";
import { crewOpened, openBot, openTab, renderApp } from "../../../test/app";

afterEach(cleanup);

const c = en.cloudRoutines;

async function openRoutines(setup?: (fake: FakeBotloft, botId: string, crewId: string) => void) {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  setup?.(fake, scout.id, ops.id);
  const host = new FakeHost();
  renderApp(fake, host);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("list", { name: "Messages" });
  openTab(/^Routines/);
  return { fake, scout, host };
}

const withFolder = (fake: FakeBotloft, _botId: string, crewId: string) => {
  fake.cloudTasks.folders.set(crewId, { name: "ana/cloud", url: "https://github.com/ana/cloud" });
};

function routine(fake: FakeBotloft, botId: string): Routine {
  return fake.routines.handlers()["routines.create"]({
    botId,
    name: "Morning",
    prompt: "Summarize",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
    timezone: "UTC",
  });
}

const inCloud = (fake: FakeBotloft, botId: string): Routine => {
  const one = routine(fake, botId);
  fake.cloudTasks.move(one, "claude_cloud");
  return one;
};

const run = (fake: FakeBotloft, routineId: string, change: Partial<RoutineRun>): RoutineRun => ({
  id: fake.id("rrn"),
  routineId,
  scheduledFor: Date.now(),
  status: "queued",
  reason: null,
  skippedCount: 0,
  nothingNew: false,
  waited: null,
  askedBy: null,
  cloud: true,
  messageId: null,
  createdAt: Date.now(),
  finishedAt: null,
  signal: null,
  ...change,
});

const methods = (fake: FakeBotloft) =>
  fake.calls
    .map((call) => call.method)
    .filter((method) =>
      [
        "routines.create",
        "routines.update",
        "routines.setPlace",
        "cloudTasks.send",
        "cloudTasks.setFolder",
      ].includes(method),
    );

function fillNew() {
  fireEvent.click(screen.getByRole("button", { name: "New routine" }));
  const dialog = screen.getByRole("dialog", { name: "New routine for Scout" });
  fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Morning" } });
  fireEvent.change(within(dialog).getByLabelText("What should Scout do?"), {
    target: { value: "Summarize what arrived" },
  });
  fireEvent.click(within(dialog).getByRole("radio", { name: c.cloud }));
  return dialog;
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const ready = (name: string) => waitFor(() => expect(button(name).disabled).toBe(false));

describe("going to the cloud", () => {
  test("nothing leaves before the owner sees it and confirms", async () => {
    const { fake } = await openRoutines(withFolder);
    fillNew();
    expect(button(c.continue).disabled).toBe(true);
    await ready(c.continue);
    fireEvent.click(button(c.continue));
    const step = await screen.findByRole("dialog", { name: c.title });
    expect(within(step).getByText(c.step.carefulBody)).toBeDefined();
    fireEvent.click(within(step).getByRole("button", { name: `${c.step.see}: ${c.step.prompt}` }));
    expect(within(step).getByText("Summarize what arrived")).toBeDefined();
    await ready(c.create);
    expect(methods(fake)).toEqual([]);

    fireEvent.click(button(c.create));
    expect(await screen.findByText(c.row.created)).toBeDefined();
    expect(methods(fake)).toEqual(["cloudTasks.send", "routines.create", "routines.setPlace"]);
    expect(screen.getByRole("button", { name: c.follow })).toBeDefined();
    expect(screen.queryByRole("button", { name: en.routines.runNow })).toBeNull();
  });

  test("a refusal at the end keeps the routine here, and trying again makes no second one", async () => {
    const { fake } = await openRoutines(withFolder);
    fake.cloudTasks.refusePlace = "cloud_refused";
    fillNew();
    await ready(c.continue);
    fireEvent.click(button(c.continue));
    await screen.findByRole("dialog", { name: c.title });
    await ready(c.create);
    fireEvent.click(button(c.create));
    expect(await screen.findByText(c.reasons.cloud_refused)).toBeDefined();
    expect(screen.getByText(c.stayed)).toBeDefined();

    fake.cloudTasks.refusePlace = null;
    await ready(c.create);
    fireEvent.click(button(c.create));
    await screen.findByText(c.row.created);
    expect(methods(fake).filter((method) => method === "routines.create")).toHaveLength(1);
  });

  test("a key in what would go stops it", async () => {
    await openRoutines((fake, botId, crewId) => {
      withFolder(fake, botId, crewId);
      fake.cloudTasks.problems = [{ kind: "key", part: "instructions", source: null }];
    });
    fillNew();
    await ready(c.continue);
    fireEvent.click(button(c.continue));
    expect(await screen.findByText(c.step.problems.key(c.step.parts.instructions))).toBeDefined();
    expect(button(c.create).disabled).toBe(true);
  });

  test("the private folder is set up right there", async () => {
    const { fake } = await openRoutines();
    fillNew();
    await screen.findByText(c.folder.title);
    expect(button(c.continue).disabled).toBe(true);
    fireEvent.click(button(c.folder.how));
    fireEvent.change(screen.getByLabelText(c.folder.address), {
      target: { value: "https://github.com/ana/cloud" },
    });
    fireEvent.click(button(c.folder.use));
    await ready(c.continue);
    expect(screen.queryByText(c.folder.title)).toBeNull();
    expect(methods(fake)).toEqual(["cloudTasks.setFolder"]);
  });

  test("says what is in the way", async () => {
    await openRoutines((fake, botId, crewId) => {
      withFolder(fake, botId, crewId);
      fake.cloudTasks.blocks = ["engine"];
    });
    fillNew();
    expect(await screen.findByText(c.blocks.engine)).toBeDefined();
    expect(button(c.continue).disabled).toBe(true);
  });
});

describe("one that is there", () => {
  async function edit(setup: (fake: FakeBotloft, botId: string) => void) {
    const opened = await openRoutines((fake, botId, crewId) => {
      withFolder(fake, botId, crewId);
      setup(fake, botId);
    });
    fireEvent.click(await screen.findByRole("button", { name: "More actions for Morning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    return opened;
  }

  test("is saved without the second step", async () => {
    const { fake } = await edit(inCloud);
    await ready("Save");
    fireEvent.click(button("Save"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(methods(fake)).toEqual(["routines.update"]);
  });

  test("comes back to the computer first, then is saved", async () => {
    const { fake } = await edit(inCloud);
    fireEvent.click(screen.getByRole("radio", { name: c.computer }));
    fireEvent.click(button("Save"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(methods(fake)).toEqual(["routines.setPlace", "routines.update"]);
    expect(await screen.findByRole("button", { name: en.routines.runNow })).toBeDefined();
  });

  test("deleted in Claude, it goes through the step again", async () => {
    await edit((fake, botId) => {
      const one = inCloud(fake, botId);
      one.cloud = one.cloud && { ...one.cloud, state: "off", problem: "gone" };
    });
    await ready(c.continue);
  });

  test("its row says it waits, and opens its page", async () => {
    const { host } = await openRoutines((fake, botId) => {
      const one = inCloud(fake, botId);
      one.lastRun = run(fake, one.id, {});
    });
    expect(await screen.findByText(c.row.queued)).toBeDefined();
    fireEvent.click(button(c.follow));
    await waitFor(() => expect(host.opened).toContain("https://claude.ai/code/routines/trig_1"));
  });
});

test("a result says where it came from, and that there is more", async () => {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.setBotState(scout.id, "idle");
  fake.chat.add(scout.id, {
    kind: "reply",
    text: "Three things arrived.",
    cloud: {
      routineId: "rtn_1",
      routine: "Morning",
      url: "https://claude.ai/code/routines/trig_1",
      ranAt: fake.now - 3 * 3_600_000,
      cut: true,
    },
  });
  renderApp(fake, new FakeHost());
  await crewOpened("Ops");
  openBot("Scout");
  expect(await screen.findByText("Three things arrived.")).toBeDefined();
  expect(screen.getByText(c.result.done)).toBeDefined();
  expect(screen.getByText(c.result.cut)).toBeDefined();
  expect(screen.getByText(/when the computer went to look for it/)).toBeDefined();
});

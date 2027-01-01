import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { RoutineRun } from "../../lib/protocol.gen";
import { crewOpened, openTab, renderApp } from "../../test/app";

afterEach(cleanup);

/** Two crews: Scout and Writer in Ops, Watcher in Site. */
function setup() {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const site = fake.addCrew("Site");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  fake.addBot(ops.id, "Writer", "Writes");
  const watcher = fake.addBot(site.id, "Watcher", "Watches");
  return { fake, scout, watcher };
}

const created = (fake: FakeBotloft) =>
  fake.calls.find((call) => call.method === "routines.create")?.params;

const options = (select: HTMLElement) =>
  [...(select as HTMLSelectElement).options].map((option) => option.textContent);

describe("new routines and past runs", () => {
  test("New routine on the routines page asks which agent, from every crew", async () => {
    const { fake, watcher } = setup();
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    // Nothing yet: the button is there all the same.
    fireEvent.click(await screen.findByRole("button", { name: "New routine" }));

    const dialog = screen.getByRole("dialog", { name: "New routine for Scout" });
    const agent = within(dialog).getByLabelText("Agent");
    // Two crews: each agent says its crew.
    expect(options(agent)).toEqual(["Scout · Ops", "Writer · Ops", "Watcher · Site"]);
    fireEvent.change(agent, { target: { value: watcher.id } });
    expect(screen.getByRole("dialog", { name: "New routine for Watcher" })).toBeDefined();

    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Uptime" } });
    fireEvent.change(within(dialog).getByLabelText("What should Watcher do?"), {
      target: { value: "Check the site is up" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create routine" }));
    await waitFor(() => expect(created(fake)).toMatchObject({ botId: watcher.id, name: "Uptime" }));
  });

  test("a crew's routines tab offers its own agents", async () => {
    const { fake } = setup();
    renderApp(fake);
    await crewOpened("Ops");
    openTab("Routines");
    fireEvent.click(await screen.findByRole("button", { name: "New routine" }));
    const dialog = screen.getByRole("dialog", { name: "New routine for Scout" });
    // One crew: the names alone.
    expect(options(within(dialog).getByLabelText("Agent"))).toEqual(["Scout", "Writer"]);
  });

  test("a routine's menu shows its runs, newest first", async () => {
    const { fake, scout } = setup();
    const routine = fake.routines.handlers()["routines.create"]({
      botId: scout.id,
      name: "Morning summary",
      prompt: "Summarize",
      schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
      timezone: "UTC",
    });
    const run = (status: RoutineRun["status"], at: number): RoutineRun => ({
      id: fake.id("rrn"),
      routineId: routine.id,
      scheduledFor: at,
      status,
      reason: status === "skipped" ? "missed" : null,
      skippedCount: status === "skipped" ? 2 : 0,
      nothingNew: false,
      waited: null,
      askedBy: null,
      cloud: false,
      messageId: null,
      createdAt: at,
      finishedAt: at,
      signal: null,
    });
    fake.routines.runs.push(
      run("failed", fake.now - 3 * 86_400_000),
      run("skipped", fake.now - 2 * 86_400_000),
      run("done", fake.now - 86_400_000),
    );
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "More actions for Morning summary" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Runs" }));

    const dialog = screen.getByRole("dialog", { name: "Runs of Morning summary" });
    const rows = await within(dialog).findAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("span")?.textContent)).toEqual([
      "Went fine",
      "2 times skipped: the computer was off",
      "Failed",
    ]);
  });
});

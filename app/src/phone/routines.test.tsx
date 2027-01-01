// The Routines tab on the phone (spec 28.17): what comes up and each
// agent's routines, the switch, the sheet with what one asks, its runs and
// "Run now", and the changes the computer sends.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatLine, PhoneRoutine } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PAGE_CAPS } from "./hello";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);
beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 20));
  history.replaceState(null, "");
});

const NOW = Date.now();
const HOUR = 3_600_000;

const line = (botId: string, name: string, createdAt: number): ChatLine => ({
  botId,
  name,
  color: "#aabbcc",
  crew: "Ops",
  crewId: "crw_ops",
  createdAt,
  state: "idle",
});

const routine = (id: string, botId: string, name: string, change: Partial<PhoneRoutine> = {}) =>
  ({
    id,
    botId,
    name,
    schedule: { kind: "manual" },
    timezone: "UTC",
    enabled: true,
    nextRunAt: null,
    failStreak: 0,
    createdAt: 1,
    ...change,
  }) satisfies PhoneRoutine;

function routines(setUp?: (phone: FakePhone) => void) {
  const phone = new FakePhone();
  phone.receive({
    t: "chats",
    bots: [line("bot_1", "Scout", 1), line("bot_2", "Writer", 2)],
    first: true,
  });
  phone.routines.list = [
    routine("rtn_w", "bot_2", "Weekly post", {
      schedule: { kind: "interval", minutes: 120 },
      nextRunAt: NOW + 2 * HOUR,
    }),
    routine("rtn_h", "bot_1", "Hourly check", {
      schedule: { kind: "interval", minutes: 60 },
      nextRunAt: NOW + HOUR,
      failStreak: 3,
      lastRun: {
        id: "run_1",
        routineId: "rtn_h",
        scheduledFor: NOW - HOUR,
        status: "failed",
        reason: null,
        skippedCount: 0,
        messageId: null,
        createdAt: NOW - HOUR,
        finishedAt: NOW - HOUR,
        signal: null,
        nothingNew: false,
        waited: null,
        askedBy: null,
        cloud: false,
      },
    }),
    routine("rtn_r", "bot_1", "Report"),
  ];
  setUp?.(phone);
  render(<PhoneApp api={phone} />);
  fireEvent.click(screen.getByRole("tab", { name: /Routines/ }));
  return phone;
}

const mine = (name: string) => screen.getByRole("region", { name: `${name}'s routines` });
const names = (region: HTMLElement) =>
  within(region)
    .getAllByRole("listitem")
    .map((row) => row.querySelector("span")?.textContent);

describe("the Routines tab", () => {
  test("lists what comes up, then each agent's routines in the chats' order", async () => {
    const phone = routines();
    await waitFor(() => screen.getByRole("heading", { name: "Coming up" }));
    expect(phone.calls.some((call) => call.method === "askRoutines")).toBe(true);
    const upcoming = screen.getByRole("heading", { name: "Coming up" }).parentElement;
    expect(
      within(upcoming as HTMLElement)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([expect.stringContaining("Hourly check"), expect.stringContaining("Weekly post")]);
    expect(names(mine("Scout"))).toEqual(["Hourly check", "Report"]);
    expect(names(mine("Writer"))).toEqual(["Weekly post"]);
    expect(within(mine("Scout")).getByText(/Failed 3 times in a row/)).toBeTruthy();
    expect(within(mine("Scout")).getByText(/When you click it · A shortcut on Home/)).toBeTruthy();
  });

  test("turns a routine off from its switch", async () => {
    const phone = routines();
    const toggle = await screen.findByRole("switch", { name: "Report on or off" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    expect(phone.calls.filter((call) => call.method === "setRoutine").map((c) => c.args)).toEqual([
      ["rtn_r", false],
    ]);
    expect(within(mine("Scout")).getByText(/When you click it · Off/)).toBeTruthy();
  });

  test("a change that does not go through says why under its switch", async () => {
    routines((phone) => {
      phone.routines.answer = { ok: false, reason: "rate_limited" };
    });
    const toggle = await screen.findByRole("switch", { name: "Report on or off" });
    fireEvent.click(toggle);
    const row = toggle.closest("li") as HTMLElement;
    await waitFor(() =>
      expect(within(row).getByRole("alert").textContent).toBe(
        "Too many changes in a row. Wait a minute and try again.",
      ),
    );
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  test("its sheet shows what it asks and its runs, and runs it now", async () => {
    const phone = routines((fake) => {
      fake.routines.details.rtn_h = {
        prompt: "Check the inbox.",
        cut: true,
        runs: [fake.routines.list[1]?.lastRun as NonNullable<PhoneRoutine["lastRun"]>],
      };
    });
    fireEvent.click(await within(await waitFor(() => mine("Scout"))).findByText("Hourly check"));
    const sheet = screen.getByRole("dialog", { name: "Hourly check" });
    await waitFor(() => within(sheet).getByText("Check the inbox."));
    expect(within(sheet).getByText("The rest is on your computer.")).toBeTruthy();
    expect(within(sheet).getByText("Failed")).toBeTruthy();
    expect(within(sheet).getByText("Routine of Scout")).toBeTruthy();

    fireEvent.click(within(sheet).getByRole("button", { name: /Run now/ }));
    await waitFor(() => expect(within(sheet).getByRole("status").textContent).toBe("Starting…"));
    expect(phone.asked.filter((ask) => ask.t === "routine.run").at(-1)).toMatchObject({
      routineId: "rtn_h",
    });
  });

  test("an agent's wait runs by itself, with no Run now", async () => {
    routines((phone) => {
      phone.routines.list.push(
        routine("rtn_wait", "bot_2", "Wait for the file", {
          schedule: { kind: "wait", on: { what: "file", path: "C:/out/report.pdf" }, until: NOW },
        }),
      );
    });
    fireEvent.click(await screen.findByText("Wait for the file"));
    const sheet = screen.getByRole("dialog", { name: "Wait for the file" });
    expect(within(sheet).getByText(/runs by itself/)).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: /Run now/ })).toBeNull();
  });

  test("what changes on the computer comes to the list", async () => {
    const phone = routines();
    await waitFor(() => mine("Scout"));
    act(() => phone.receive({ t: "routine.gone", routineId: "rtn_r" }));
    expect(names(mine("Scout"))).toEqual(["Hourly check"]);
    act(() => phone.receive({ t: "routine", routine: routine("rtn_n", "bot_2", "New one") }));
    expect(names(mine("Writer"))).toEqual(["Weekly post", "New one"]);
  });

  test("with none, says how to make one", async () => {
    routines((phone) => {
      phone.routines.list = [];
    });
    expect(await screen.findByText("No routines yet")).toBeTruthy();
  });

  test("a computer that does not list them has no tab", () => {
    const phone = new FakePhone();
    phone.set({
      computerApp: { version: "0.25.0", caps: PAGE_CAPS.filter((cap) => cap !== "routines") },
    });
    render(<PhoneApp api={phone} />);
    expect(screen.queryByRole("tab", { name: /Routines/ })).toBeNull();
  });
});

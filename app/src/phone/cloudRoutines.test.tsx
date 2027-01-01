// Routines in Claude's cloud on the phone (spec 54.8): the way to each at
// claude.ai, the ones that go on with the computer off, kept behind the PIN.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { en } from "../i18n/en";
import type { PhoneRoutine } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";
import { noRoutines, RoutinesTalk } from "./routinesTalk";
import type { KeptRoutine } from "./store";

afterEach(cleanup);
beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 20));
  history.replaceState(null, "");
});

const c = en.cloudRoutines;
const URL = "https://claude.ai/code/routines/trig_1";

const routine = (id: string, change: Partial<PhoneRoutine> = {}): PhoneRoutine => ({
  id,
  botId: "bot_1",
  name: id,
  schedule: { kind: "interval", minutes: 60 },
  timezone: "UTC",
  enabled: true,
  nextRunAt: Date.now() + 3_600_000,
  failStreak: 0,
  createdAt: 1,
  ...change,
});

test("one in the cloud is followed in Claude, not run from here", async () => {
  const phone = new FakePhone();
  phone.routines.list = [routine("Morning", { cloudUrl: URL })];
  render(<PhoneApp api={phone} start={{ tab: "routines" }} />);
  fireEvent.click((await screen.findAllByText("Morning"))[0] as HTMLElement);
  const sheet = await screen.findByRole("dialog", { name: "Morning" });
  const link = within(sheet).getByRole("link", { name: c.follow });
  expect(link.getAttribute("href")).toBe(URL);
  expect(within(sheet).queryByRole("button", { name: en.routines.runNow })).toBeNull();
});

test("with the computer off, those kept from before are still there", () => {
  const phone = new FakePhone();
  phone.sendable = false;
  phone.set({
    computer: "offline",
    computerApp: null,
    keptCloud: [{ id: "rtn_1", name: "Morning", url: URL }],
  });
  render(<PhoneApp api={phone} start={{ tab: "routines" }} />);
  expect(screen.getByText(c.phone.still)).toBeDefined();
  expect(screen.getByRole("link", { name: /Morning/ }).getAttribute("href")).toBe(URL);
});

test("only names and pages of the ones on are kept, and only when they change", () => {
  let state = { ...noRoutines };
  const kept: KeptRoutine[][] = [];
  const talk = new RoutinesTalk(
    () => state as never,
    (change) => {
      state = { ...state, ...change };
    },
    async () => true,
    async () => ({ ok: true }),
    (cloud) => kept.push(cloud),
  );
  const list = [
    routine("on", { cloudUrl: URL }),
    routine("off", { cloudUrl: URL, enabled: false }),
    routine("here"),
    routine("odd", { cloudUrl: "https://example.com/x" }),
  ];
  talk.handle({ t: "routines", routines: list, first: true });
  talk.handle({ t: "routines", routines: list, first: true });
  expect(kept).toEqual([[{ id: "on", name: "on", url: URL }]]);
  talk.handle({ t: "routine.gone", routineId: "on" });
  expect(kept.at(-1)).toEqual([]);
});

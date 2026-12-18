import { describe, expect, test } from "vitest";
import { call, fallAsleep, HOMES, wake } from "./motion/moments";
import { ToyRig } from "./motion/rig";
import { changeOf, fidgetsOf, homeOf, workOf } from "./toyMoves";

describe("what a toy does in each mood", () => {
  test("holds still in the pose of its mood", () => {
    expect(homeOf("awake")).toBe(HOMES.awake);
    expect(homeOf(undefined)).toBe(HOMES.awake);
    expect(homeOf("working")).toBe(HOMES.awake);
    expect(homeOf("idle")).toBe(HOMES.asleep);
    expect(homeOf("sleeping")).toBe(HOMES.asleep);
    expect(homeOf("waiting")).toBe(HOMES.waiting);
    expect(homeOf("tired")).toBe(HOMES.tired);
  });

  test("plays a script on and on only while it works, one for each task", () => {
    expect(workOf("awake", "write")).toBeNull();
    expect(workOf("waiting", "ask")).toBeNull();
    expect(workOf("working", "write")).toBe(workOf("working", "write"));
    expect(workOf("working", "write")).not.toBe(workOf("working", "search"));
    // Where nothing says what the agent does, it writes.
    expect(workOf("working", null)).toBe(workOf("working", "write"));
  });

  test("wakes, falls asleep and asks the owner as its mood changes", () => {
    const from = (mood: Parameters<typeof homeOf>[0], starting = false) => ({ mood, starting });
    expect(changeOf(from("sleeping"), "working")).toBe(wake);
    expect(changeOf(from("awake"), "idle")).toBe(fallAsleep);
    expect(changeOf(from("working"), "waiting")).toBe(call);
    expect(changeOf(from("waiting"), "working")).toBeNull();
    expect(changeOf(from("idle"), "sleeping")).toBeNull();
    // It showed up like this.
    expect(changeOf(from(undefined), "waiting")).toBeNull();
    // Asleep, it wakes to wait; the waking says it.
    expect(changeOf(from("idle"), "waiting")).toBe(wake);
  });

  test("cheers for finished work, then falls asleep in one go", () => {
    const cheered = changeOf({ mood: "working", starting: false }, "idle");
    expect(cheered).not.toBeNull();
    expect(cheered).not.toBe(fallAsleep);
    // One that only finished starting up just falls asleep.
    expect(changeOf({ mood: "working", starting: true }, "idle")).toBe(fallAsleep);
    const rig = new ToyRig(0.4, HOMES.asleep);
    if (cheered) rig.play(cheered);
    let smiled = false;
    for (let at = 0; at < 10 && !rig.rested; at += 1 / 30) {
      rig.update(1 / 30);
      smiled ||= rig.pose.laugh > 0.5;
    }
    expect(smiled).toBe(true);
    expect(rig.rested).toBe(true);
    expect(rig.pose.w[2]).toBeCloseTo(1, 1);
  });

  test("turned back on with nothing to do, it wakes and goes back to sleep", () => {
    const act = changeOf({ mood: "sleeping", starting: false }, "idle");
    expect(act).not.toBeNull();
    expect(act).not.toBe(wake);
  });

  test("never makes the same small move twice in a row", () => {
    let turn = 0;
    const fidgets = fidgetsOf(() => (turn++ % 7) / 7);
    let last = fidgets.next("awake");
    for (let round = 0; round < 30; round++) {
      const next = fidgets.next("awake");
      expect(next).not.toBe(last);
      last = next;
    }
    expect(fidgets.everyMs("sleeping")).toBeGreaterThan(fidgets.everyMs("awake"));
  });
});

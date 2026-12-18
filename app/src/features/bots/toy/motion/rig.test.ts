import { describe, expect, test } from "vitest";
import type { Doing } from "../../mascotLook";
import { call, cheer, FIDGETS, fallAsleep, HOMES, poke, wake } from "./moments";
import { ToyRig } from "./rig";
import { type Act, FRONT, type Prop } from "./stage";
import { workLaptop } from "./workLaptop";
import { workObjects } from "./workObjects";

const STEP = 1 / 30;

/** Steps `rig` for `seconds`, calling `each` after every step. */
function run(rig: ToyRig, seconds: number, each?: () => void): void {
  for (let at = 0; at < seconds; at += STEP) {
    rig.update(STEP);
    each?.();
  }
}

/** Seconds until `rig` rests, or `most` if it never does. */
function untilRested(rig: ToyRig, most = 12): number {
  for (let at = 0; at < most; at += STEP) {
    if (rig.rested) return at;
    rig.update(STEP);
  }
  return most;
}

const TASKS: Doing[] = ["think", "write", "read", "search", "browse", "run", "control", "ask"];
const MOMENTS: Record<string, Act> = { wake, cheer, fallAsleep, call, poke };
/** The tasks that take a thing of their own; the rest are done at the laptop. */
const THINGS: Partial<Record<Doing, Prop>> = { search: "lens", read: "book", control: "cursor" };

describe("the mascot's rig", () => {
  test("stands in its home, at rest, from the start", () => {
    const rig = new ToyRig(0.3, HOMES.asleep);
    expect(rig.rested).toBe(true);
    expect(rig.pose.w[2]).toBe(1);
    expect(rig.pose.sy).toBeLessThan(1);
  });

  test("moves to a new home without a jump, and rests there", () => {
    const rig = new ToyRig(0.3);
    rig.setHome(HOMES.waiting);
    let last = rig.pose.roll;
    let most = 0;
    run(rig, 3, () => {
      most = Math.max(most, Math.abs(rig.pose.roll - last));
      last = rig.pose.roll;
    });
    expect(rig.rested).toBe(true);
    expect(rig.pose.roll).toBeCloseTo((HOMES.waiting.roll * Math.PI) / 180, 1);
    // No more than a few degrees in one frame.
    expect(most).toBeLessThan(0.08);
  });

  test("plays a script once over the one that runs on, which then starts over", () => {
    const rig = new ToyRig(0.3);
    let rounds = 0;
    const work: Act = function* (stage) {
      rounds += 1;
      stage.hold("laptop");
      yield 0.5;
    };
    const once: Act = function* (stage) {
      stage.aim({ roll: 20 });
      yield 0.4;
    };
    rig.keep(work);
    run(rig, 1.2);
    expect(rounds).toBeGreaterThanOrEqual(2);
    expect(rig.held.prop).toBe("laptop");
    expect(rig.busy).toBe(true);
    const before = rounds;
    rig.play(once);
    expect(rig.playing).toBe(true);
    expect(rig.busy).toBe(false);
    run(rig, 0.3);
    // It put the laptop away to play.
    expect(rig.held.out).toBeLessThan(0.6);
    expect(rounds).toBe(before);
    run(rig, 1);
    expect(rig.playing).toBe(false);
    expect(rounds).toBeGreaterThan(before);
    rig.keep(null);
    expect(untilRested(rig)).toBeLessThan(4);
    expect(rig.held.prop).toBeNull();
  });

  test("a small move of its own gives way to work that starts; a moment does not", () => {
    const long: Act = function* (stage) {
      stage.aim({ roll: 15 });
      yield 3;
    };
    const work: Act = function* (stage) {
      stage.hold("laptop");
      yield 0.5;
    };
    const fidgeting = new ToyRig(0.3);
    fidgeting.play(long, true);
    fidgeting.keep(work);
    expect(fidgeting.busy).toBe(true);
    run(fidgeting, 0.5);
    expect(fidgeting.held.prop).toBe("laptop");

    const cheering = new ToyRig(0.3);
    cheering.play(long);
    cheering.keep(work);
    expect(cheering.busy).toBe(false);
    run(cheering, 0.5);
    expect(cheering.held.prop).toBeNull();
    run(cheering, 3.2);
    expect(cheering.busy).toBe(true);
  });

  test("falling asleep, its lids never open again on the way to its sleeping eyes", () => {
    const rig = new ToyRig(0.41);
    rig.setHome(HOMES.asleep);
    rig.play(fallAsleep);
    // The nod, the catch and the second nod; then it sinks into its sleeping pose.
    run(rig, 1.3);
    let widest = 0;
    run(rig, 3, () => {
      widest = Math.max(widest, rig.pose.eyeOpen * (rig.pose.w[0] ?? 0));
    });
    expect(widest).toBeLessThan(0.5);
    expect(rig.pose.w[2]).toBeCloseTo(1, 1);
  });

  test("a hop leaves the ground and lands back on it", () => {
    const rig = new ToyRig(0.3);
    rig.hop({ height: 14 });
    let highest = 0;
    run(rig, 1.5, () => {
      highest = Math.min(highest, rig.pose.y);
    });
    expect(highest).toBeLessThan(-10);
    expect(Math.abs(rig.pose.y)).toBeLessThan(0.5);
    expect(untilRested(rig)).toBeLessThan(2);
  });

  test("turns to a pointer and lets go of it", () => {
    const rig = new ToyRig(0.3);
    rig.setPointer(1, 0, 1);
    run(rig, 1.5);
    expect(rig.pose.yaw).toBeGreaterThan(0.3);
    expect(rig.pose.lookX).toBeGreaterThan(3);
    // Looking there is a pose it can hold.
    expect(untilRested(rig)).toBeLessThan(1);
    rig.setPointer(0, 0, 0);
    run(rig, 2);
    expect(Math.abs(rig.pose.yaw)).toBeLessThan(0.05);
    expect(rig.rested).toBe(true);
  });

  test("its eyes go up with its head: up is positive in a script and to a pointer above it", () => {
    // The package draws the eyes down the screen with a positive `lookY`; ours is the other way.
    const rig = new ToyRig(0.3);
    rig.setHome({ ...FRONT, pitch: 10, lookY: 4 }, true);
    rig.update(STEP);
    expect(rig.pose.pitch).toBeGreaterThan(0.1);
    expect(rig.pose.lookY).toBeLessThan(-3);
    const other = new ToyRig(0.3);
    other.setPointer(0, -1, 1);
    run(other, 1.5);
    expect(other.pose.pitch).toBeGreaterThan(0.1);
    expect(other.pose.lookY).toBeLessThan(-3);
  });

  test("two mascots never move in step", () => {
    const one = new ToyRig(0.21);
    const other = new ToyRig(0.77);
    one.keep(workLaptop("write"));
    other.keep(workLaptop("write"));
    let apart = 0;
    run(one, 20, () => {
      other.update(STEP);
      if (Math.abs(one.pose.yaw - other.pose.yaw) > 0.05) apart += 1;
    });
    expect(apart).toBeGreaterThan(150);
  });
});

describe("what a mascot plays", () => {
  for (const [name, act] of Object.entries(MOMENTS)) {
    for (const [mood, home] of Object.entries(HOMES)) {
      test(`${name} ends at rest in the pose of ${mood}`, () => {
        const rig = new ToyRig(0.41, home);
        rig.play(act);
        expect(untilRested(rig)).toBeLessThan(8);
        expect(rig.pose.laugh).toBeLessThan(0.05);
        expect(rig.pose.w[2]).toBeCloseTo(home.doze, 1);
        expect(Math.abs(rig.pose.y - home.y)).toBeLessThan(1);
      });
    }
  }

  for (const [mood, acts] of Object.entries(FIDGETS)) {
    test(`the small moves of ${mood} end at rest in its pose`, () => {
      const home = HOMES[mood as keyof typeof HOMES];
      for (const [index, act] of acts.entries()) {
        const rig = new ToyRig(0.1 + index / 10, home);
        rig.play(act);
        expect(untilRested(rig, 14)).toBeLessThan(14);
        expect(rig.pose.w[2]).toBeCloseTo(home.doze, 1);
      }
    });
  }

  test("a cheer never shows the thin side nor goes upside down", () => {
    for (const seed of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
      const rig = new ToyRig(seed);
      rig.play(cheer);
      run(rig, 2.5, () => {
        expect(Math.abs(rig.pose.yaw)).toBeLessThan(1);
        expect(Math.abs(rig.pose.roll)).toBeLessThan(1);
        // Never out of its canvas, even under a tall hat.
        expect(rig.pose.y).toBeGreaterThan(-24);
      });
    }
  });
});

describe("a mascot at work", () => {
  for (const doing of TASKS) {
    test(`${doing}: its thing in hand, on the ground, facing the owner`, () => {
      const rig = new ToyRig(0.63, FRONT);
      rig.keep(workObjects(doing));
      run(rig, 1.5);
      let still = 0;
      let frames = 0;
      let last = { ...rig.pose };
      run(rig, 40, () => {
        const { pose } = rig;
        expect(rig.held.prop).toBe(THINGS[doing] ?? "laptop");
        expect(pose.y).toBeGreaterThan(-8);
        expect(Math.abs(pose.yaw)).toBeLessThan(0.9);
        // Only a line that pleases a reader curves its eyes a little, for a moment.
        expect(pose.laugh).toBeLessThanOrEqual(doing === "read" ? 0.6 : 0);
        const moved =
          Math.abs(pose.y - last.y) +
          Math.abs(pose.x - last.x) +
          30 * Math.abs(pose.roll - last.roll) +
          20 * Math.abs(pose.yaw - last.yaw) +
          100 * Math.abs(pose.sy - last.sy);
        if (moved < 0.12) still += 1;
        frames += 1;
        last = { ...pose };
      });
      // It rests between its gestures: never a tremor, never a statue. Reading, the body
      // holds stiller than that and the eyes do the work (workRead.test.ts).
      expect(still / frames).toBeGreaterThan(0.15);
      expect(still / frames).toBeLessThan(doing === "read" ? 0.99 : 0.9);
    });
  }

  test("goes from one task to the next without closing the laptop", () => {
    const rig = new ToyRig(0.63, FRONT);
    rig.keep(workLaptop("write"));
    run(rig, 3);
    rig.keep(workLaptop("think"));
    run(rig, 3, () => {
      expect(rig.held.prop).toBe("laptop");
      expect(rig.held.out).toBeGreaterThan(0.9);
    });
  });
});

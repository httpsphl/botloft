import { describe, expect, test } from "vitest";
import { along } from "./props/prop";
import { ToyRig } from "./rig";
import type { Act } from "./stage";
import { FRONT } from "./stage";
import { workLaptop } from "./workLaptop";
import { workObjects } from "./workObjects";
import { read } from "./workRead";

const STEP = 1 / 30;

/** Steps `rig` for `seconds`, calling `each` with the time after every step. */
function run(rig: ToyRig, seconds: number, each?: (at: number) => void): void {
  for (let at = 0; at < seconds; at += STEP) {
    rig.update(STEP);
    each?.(at);
  }
}

/** A reader a while into its book, and the seconds at which its leaves turned over `seconds`. */
function turns(seed: number, seconds: number): number[] {
  const rig = new ToyRig(seed, FRONT);
  rig.keep(read);
  const at: number[] = [];
  let last = 0;
  run(rig, seconds, (now) => {
    const way = along(rig.held.play, rig.held.turn);
    if (last < 0.5 && way >= 0.5) at.push(now);
    last = way;
  });
  return at;
}

describe("a mascot reading", () => {
  test("puts away what it held and takes the book out", () => {
    const rig = new ToyRig(0.3, FRONT);
    rig.keep(workLaptop("write"));
    run(rig, 3);
    expect(rig.held.prop).toBe("laptop");
    rig.keep(read);
    run(rig, 1.5);
    expect(rig.held.prop).toBe("book");
    expect(rig.held.out).toBeGreaterThan(0.9);
  });

  test("its book comes out at its own place, with no leaf left half turned by the last thing", () => {
    // The script's side of a change of thing: it aims the book's place in its first step, so that
    // is where the rig takes it out (the rig's own side is in rigHold.test.ts).
    for (const before of [
      workLaptop("write"),
      workObjects("search"),
      workObjects("control"),
    ] as Act[]) {
      for (const seed of [0.05, 0.37, 0.5, 0.95]) {
        const rig = new ToyRig(seed, FRONT);
        rig.keep(before);
        run(rig, 3);
        rig.keep(read);
        run(rig, 2, () => {
          const { held } = rig;
          if (held.prop !== "book" || held.out <= 0.01) return;
          const t = (along(held.play, held.turn) - 0.05) / 0.8;
          expect(t > 0 && t < 1).toBe(false);
          expect(Math.abs(held.x) + Math.abs(held.y)).toBeLessThan(1.5);
          expect(Math.abs(held.turn)).toBeLessThan(1.5);
        });
      }
    }
  });

  test("its eyes do the reading, down in the book, while its body holds still", () => {
    const rig = new ToyRig(0.63, FRONT);
    rig.keep(read);
    run(rig, 2);
    let [frames, still, eyes, down] = [0, 0, 0, 0];
    let last = { ...rig.pose };
    run(rig, 40, () => {
      const { pose } = rig;
      expect(rig.held.prop).toBe("book");
      // No hop, no spin: it is absorbed, and a line that pleases it only curves its eyes a little.
      expect(pose.y).toBeGreaterThan(-8);
      expect(Math.abs(pose.yaw)).toBeLessThan(0.3);
      expect(pose.laugh).toBeLessThanOrEqual(0.6);
      const moved =
        Math.abs(pose.y - last.y) +
        Math.abs(pose.x - last.x) +
        30 * Math.abs(pose.roll - last.roll) +
        20 * Math.abs(pose.yaw - last.yaw) +
        100 * Math.abs(pose.sy - last.sy);
      if (moved < 0.12) still += 1;
      if (Math.abs(pose.lookX - last.lookX) + Math.abs(pose.lookY - last.lookY) > 0.02) eyes += 1;
      // The package's eyes go down the screen with a positive `lookY`.
      if (pose.lookY > 0.5) down += 1;
      frames += 1;
      last = { ...pose };
    });
    expect(still / frames).toBeGreaterThan(0.75);
    // Never a statue: the eyes travel most of the time, and mostly in the book.
    expect(eyes / frames).toBeGreaterThan(0.3);
    expect(down / frames).toBeGreaterThan(0.7);
  });

  test("a leaf turns every few seconds, and never turns back", () => {
    const rig = new ToyRig(0.41, FRONT);
    rig.keep(read);
    let last = 0;
    let turned = 0;
    run(rig, 90, () => {
      const way = along(rig.held.play, rig.held.turn);
      if (way < last - 0.02) {
        // It only starts over once the leaf is long down, where no leaf is drawn.
        expect(last).toBeGreaterThan(0.95);
        expect(way).toBeLessThan(0.05);
        turned += 1;
      }
      last = way;
    });
    // Every six to fourteen seconds or so.
    expect(turned).toBeGreaterThanOrEqual(5);
    expect(turned).toBeLessThanOrEqual(15);
  });

  test("it reads its own book: a leaf lifts on our left, and the eyes land with it on our right", () => {
    // It faces us, so the page on its right, the one it has just finished, is on our left.
    const rig = new ToyRig(0.3, FRONT);
    rig.keep(read);
    let [was, lifted] = [false, 0];
    run(rig, 60, () => {
      const t = (along(rig.held.play, rig.held.turn) - 0.05) / 0.8;
      const now = rig.held.out > 0.97 && t > 0 && t < 1;
      if (now && !was) {
        expect(rig.pose.lookX).toBeLessThan(-1);
        lifted += 1;
      }
      if (was && !now) expect(rig.pose.lookX).toBeGreaterThan(1);
      was = now;
    });
    expect(lifted).toBeGreaterThanOrEqual(3);
  });

  test("it starts on the page on our right, and its eyes cross a line from our right to our left", () => {
    const rig = new ToyRig(0.3, FRONT);
    rig.keep(read);
    run(rig, 1.5);
    let [first, frames, leftward, rightward, last] = [0, 0, 0, 0, rig.pose.lookX];
    run(rig, 40, (at) => {
      const move = rig.pose.lookX - last;
      last = rig.pose.lookX;
      if (at < 1.5) {
        first += rig.pose.lookX;
        frames += 1;
      }
      // A line is read slowly and the way back to the next one is quick: more frames go the
      // reading's way than the other.
      if (move < -0.01) leftward += 1;
      if (move > 0.01) rightward += 1;
    });
    expect(first / frames).toBeGreaterThan(1);
    expect(leftward).toBeGreaterThan(rightward * 1.3);
  });

  test("two readers never keep the same beat", () => {
    const [one, other] = [turns(0.21, 60), turns(0.77, 60)];
    expect(one.length).toBeGreaterThan(2);
    expect(other.length).toBeGreaterThan(2);
    const apart = one.filter((at, index) => Math.abs(at - (other[index] ?? 0)) > 0.4).length;
    expect(apart).toBeGreaterThan(one.length / 2);
  });
});

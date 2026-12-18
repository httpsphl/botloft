import { afterEach, beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { join, keepMoving, liven, pickWith, type Toy } from "./toyClock";

interface FakeToy extends Toy {
  rig: {
    update: Mock<(dt: number) => void>;
    rested: boolean;
    setPointer: Mock<(x: number, y: number, strength: number) => void>;
  };
  draw: Mock<(still: boolean) => void>;
  settle: Mock<() => void>;
  fidget: { everyMs: () => number; play: Mock<() => void> };
}

/** Lets what watches the page's root hear of a change: jsdom tells it in a microtask. */
const heard = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

const leaves: (() => void)[] = [];

function toy(): FakeToy {
  const root = document.createElement("span");
  document.body.append(root);
  return {
    rig: {
      update: vi.fn<(dt: number) => void>(),
      rested: true,
      setPointer: vi.fn<(x: number, y: number, strength: number) => void>(),
    },
    draw: vi.fn<(still: boolean) => void>(),
    settle: vi.fn<() => void>(),
    root,
    fidget: { everyMs: () => 14000, play: vi.fn<() => void>() },
  };
}

function joined(one: FakeToy, always = false): FakeToy {
  leaves.push(join(one, always));
  return one;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
  // No small moves unless a test asks for them.
  pickWith(() => 1);
});

afterEach(() => {
  for (const leave of leaves.splice(0)) leave();
  vi.useRealTimers();
  pickWith(Math.random);
  document.documentElement.removeAttribute("data-motion");
  document.documentElement.removeAttribute("data-blurred");
  document.body.replaceChildren();
});

describe("the toy mascots' clock", () => {
  test("steps a working mascot on and on and leaves a still one alone", () => {
    const working = joined(toy(), true);
    const still = joined(toy());
    vi.advanceTimersByTime(1000);
    expect(working.rig.update.mock.calls.length).toBeGreaterThanOrEqual(25);
    expect(working.draw).toHaveBeenLastCalledWith(false);
    expect(still.rig.update).not.toHaveBeenCalled();
    expect(still.draw).not.toHaveBeenCalled();
  });

  test("moves a mascot until its rig rests, then draws it still once", () => {
    const one = joined(toy());
    one.rig.rested = false;
    liven(one);
    vi.advanceTimersByTime(600);
    const steps = one.rig.update.mock.calls.length;
    expect(steps).toBeGreaterThan(12);
    expect(one.draw).toHaveBeenLastCalledWith(false);
    one.rig.rested = true;
    vi.advanceTimersByTime(100);
    expect(one.draw).toHaveBeenLastCalledWith(true);
    const draws = one.draw.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.draw.mock.calls.length).toBe(draws);
    expect(one.rig.update.mock.calls.length).toBeLessThanOrEqual(steps + 3);
  });

  test("keeps one moving for as long as it was asked to, even at rest", () => {
    const one = joined(toy());
    liven(one, 500);
    vi.advanceTimersByTime(400);
    expect(one.draw).toHaveBeenLastCalledWith(false);
    vi.advanceTimersByTime(300);
    expect(one.draw).toHaveBeenLastCalledWith(true);
  });

  test("never passes a long pause on to the rig as one step", () => {
    const one = joined(toy());
    vi.advanceTimersByTime(60_000);
    one.rig.rested = false;
    liven(one);
    vi.advanceTimersByTime(100);
    expect(one.rig.update.mock.calls[0]?.[0]).toBeLessThan(0.05);
  });

  test("starts and stops a mascot's motion as its work does", () => {
    const one = joined(toy());
    keepMoving(one, true);
    vi.advanceTimersByTime(500);
    expect(one.rig.update).toHaveBeenCalled();
    keepMoving(one, false);
    vi.advanceTimersByTime(200);
    const steps = one.rig.update.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.rig.update.mock.calls.length).toBe(steps);
    expect(one.draw).toHaveBeenLastCalledWith(true);
    // Nothing moves: only the picker of small moves is left.
    expect(vi.getTimerCount()).toBe(1);
  });

  test("holds still while the window has no focus", async () => {
    document.documentElement.setAttribute("data-blurred", "");
    const one = joined(toy(), true);
    vi.advanceTimersByTime(1000);
    expect(one.rig.update).not.toHaveBeenCalled();
    document.documentElement.removeAttribute("data-blurred");
    await heard();
    vi.advanceTimersByTime(1000);
    expect(one.rig.update).toHaveBeenCalled();
  });

  test("what moved stands in its pose when the window loses the focus, and nothing polls for it to come back", async () => {
    const one = joined(toy(), true);
    vi.advanceTimersByTime(500);
    expect(one.draw).toHaveBeenLastCalledWith(false);
    document.documentElement.setAttribute("data-blurred", "");
    vi.advanceTimersByTime(100);
    expect(one.settle).toHaveBeenCalledTimes(1);
    expect(one.draw).toHaveBeenLastCalledWith(true);
    const steps = one.rig.update.mock.calls.length;
    // Only the picker of small moves is left.
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(60_000);
    expect(one.rig.update.mock.calls.length).toBe(steps);
    document.documentElement.removeAttribute("data-blurred");
    await heard();
    vi.advanceTimersByTime(200);
    expect(one.rig.update.mock.calls.length).toBeGreaterThan(steps);
    expect(one.draw).toHaveBeenLastCalledWith(false);
  });

  test("never moves with less motion, and moves again once it is turned off", async () => {
    document.documentElement.setAttribute("data-motion", "less");
    const one = joined(toy(), true);
    liven(one, 1000);
    vi.advanceTimersByTime(2000);
    expect(one.rig.update).not.toHaveBeenCalled();
    document.documentElement.removeAttribute("data-motion");
    await heard();
    vi.advanceTimersByTime(200);
    expect(one.rig.update).toHaveBeenCalled();
  });

  test("a mascot scrolled out of view is not stepped, and moves again when it is back", async () => {
    type Entry = { target: Element; isIntersecting: boolean };
    let tell: (entries: Entry[]) => void = () => {};
    class FakeObserver {
      constructor(callback: (entries: Entry[]) => void) {
        tell = callback;
      }
      observe(): void {}
      unobserve(): void {}
    }
    vi.resetModules();
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    // A clock of its own, made with the observer in place.
    const clock = await import("./toyClock");
    const one = toy();
    const leave = clock.join(one, true);
    try {
      vi.advanceTimersByTime(300);
      const steps = one.rig.update.mock.calls.length;
      expect(steps).toBeGreaterThan(5);
      expect(clock.watched(one)).toBe(true);
      tell([{ target: one.root, isIntersecting: false }]);
      vi.advanceTimersByTime(1000);
      // One last drawing, as a still picture.
      expect(one.draw).toHaveBeenLastCalledWith(true);
      expect(one.rig.update.mock.calls.length).toBe(steps);
      expect(clock.watched(one)).toBe(false);
      tell([{ target: one.root, isIntersecting: true }]);
      vi.advanceTimersByTime(300);
      expect(one.rig.update.mock.calls.length).toBeGreaterThan(steps + 5);
    } finally {
      leave();
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  test("lets a still mascot make a small move now and then", () => {
    pickWith(() => 0);
    const one = joined(toy());
    one.fidget.play.mockImplementation(() => {
      one.rig.rested = false;
    });
    vi.advanceTimersByTime(2100);
    expect(one.fidget.play).toHaveBeenCalledTimes(1);
    expect(one.rig.update).toHaveBeenCalled();
    // Not another while it still moves.
    vi.advanceTimersByTime(4000);
    expect(one.fidget.play).toHaveBeenCalledTimes(1);
  });

  test("asks nothing of a still picture, nor of one that works", () => {
    pickWith(() => 0);
    const picture = joined({ ...toy(), held: () => true });
    picture.rig.rested = false;
    const working = joined(toy(), true);
    liven(picture, 1000);
    vi.advanceTimersByTime(4100);
    expect(picture.fidget.play).not.toHaveBeenCalled();
    expect(picture.rig.update).not.toHaveBeenCalled();
    expect(working.fidget.play).not.toHaveBeenCalled();
  });

  test("never starts a small move while two mascots already make theirs", () => {
    const all = [joined(toy()), joined(toy()), joined(toy()), joined(toy())];
    liven(all[0] as FakeToy, 10000);
    liven(all[1] as FakeToy, 10000);
    vi.advanceTimersByTime(100);
    pickWith(() => 0);
    vi.advanceTimersByTime(4100);
    expect(all[2]?.fidget.play).not.toHaveBeenCalled();
    expect(all[3]?.fidget.play).not.toHaveBeenCalled();
  });

  test("forgets a mascot that leaves, and stops when none is left", () => {
    const one = toy();
    const leave = join(one, true);
    vi.advanceTimersByTime(200);
    leave();
    const steps = one.rig.update.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.rig.update.mock.calls.length).toBe(steps);
    expect(vi.getTimerCount()).toBe(0);
  });
});

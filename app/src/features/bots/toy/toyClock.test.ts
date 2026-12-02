import { afterEach, beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { join, keepMoving, liven, pickWith, type RestPose, type Toy } from "./toyClock";

interface FakeToy extends Toy {
  sim: {
    update: Mock<(dt: number) => void>;
    state: string;
    pose: RestPose;
    setTurn: Mock<(k: number) => void>;
    setPointer: Mock<(x: number, y: number, strength: number) => void>;
    setJump: Mock<(jump: { every: number }) => void>;
  };
  draw: Mock<(still: boolean) => void>;
}

const REST: RestPose = { yaw: 0, y: 0, sx: 1, sy: 1, blinkL: 0, blinkR: 0, lookX: 0, lookY: 0 };

const leaves: (() => void)[] = [];

function toy(state = "default"): FakeToy {
  const root = document.createElement("span");
  document.body.append(root);
  return {
    sim: {
      update: vi.fn<(dt: number) => void>(),
      state,
      pose: { ...REST },
      setTurn: vi.fn<(k: number) => void>(),
      setPointer: vi.fn<(x: number, y: number, strength: number) => void>(),
      setJump: vi.fn<(jump: { every: number }) => void>(),
    },
    draw: vi.fn<(still: boolean) => void>(),
    root,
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
  // No moments unless a test asks for them.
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
    expect(working.sim.update.mock.calls.length).toBeGreaterThanOrEqual(25);
    expect(working.draw).toHaveBeenLastCalledWith(false);
    expect(still.sim.update).not.toHaveBeenCalled();
    expect(still.draw).not.toHaveBeenCalled();
  });

  test("moves a still mascot only for its moment, then draws it still once", () => {
    const one = joined(toy());
    liven(one, 500);
    // Its moment, then half a second to turn back to the front.
    vi.advanceTimersByTime(1200);
    const steps = one.sim.update.mock.calls.length;
    expect(steps).toBeGreaterThan(25);
    expect(steps).toBeLessThan(40);
    expect(one.draw).toHaveBeenLastCalledWith(true);
    const draws = one.draw.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.draw.mock.calls.length).toBe(draws);
  });

  test("ends a moment facing front, on the ground, before it holds still", () => {
    const one = joined(toy());
    one.sim.pose = { ...REST, yaw: 0.55 };
    liven(one, 300);
    expect(one.sim.setTurn).toHaveBeenLastCalledWith(1);
    vi.advanceTimersByTime(1500);
    // Its moment is over, but it still turns its head back.
    expect(one.sim.setTurn).toHaveBeenLastCalledWith(0);
    expect(one.sim.setPointer).toHaveBeenLastCalledWith(0, 0, 1);
    expect(one.sim.setJump).toHaveBeenLastCalledWith({ every: 0 });
    expect(one.draw).toHaveBeenLastCalledWith(false);
    one.sim.pose = { ...REST, yaw: 2 * Math.PI + 0.01 };
    vi.advanceTimersByTime(100);
    expect(one.draw).toHaveBeenLastCalledWith(true);
    const draws = one.draw.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.draw.mock.calls.length).toBe(draws);
  });

  test("ends a moment on its gaze instead, its head turned to it", () => {
    const one = joined(toy());
    one.gaze = { x: 0.8, y: -0.2, strength: 1 };
    liven(one, 300);
    vi.advanceTimersByTime(400);
    expect(one.sim.setPointer).toHaveBeenLastCalledWith(0.8, -0.2, 1);
    // As the package turns a head to a pointer: off the front, eyes to the side.
    one.sim.pose = { ...REST, yaw: 0.35, lookX: 3.6, lookY: -0.6 };
    vi.advanceTimersByTime(600);
    expect(one.draw).toHaveBeenLastCalledWith(true);
  });

  test("gives up turning back after a few seconds", () => {
    const one = joined(toy());
    one.sim.pose = { ...REST, y: -20 };
    liven(one, 100);
    vi.advanceTimersByTime(3500);
    expect(one.draw).toHaveBeenLastCalledWith(true);
  });

  test("starts and stops a mascot's motion as its work does", () => {
    const one = joined(toy());
    keepMoving(one, true);
    vi.advanceTimersByTime(500);
    expect(one.sim.update).toHaveBeenCalled();
    keepMoving(one, false);
    vi.advanceTimersByTime(700);
    const steps = one.sim.update.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.sim.update.mock.calls.length).toBe(steps);
    // Nothing moves: only the moments' picker is left.
    expect(vi.getTimerCount()).toBe(1);
  });

  test("holds still while the window has no focus", () => {
    document.documentElement.setAttribute("data-blurred", "");
    const one = joined(toy(), true);
    vi.advanceTimersByTime(1000);
    expect(one.sim.update).not.toHaveBeenCalled();
    document.documentElement.removeAttribute("data-blurred");
    vi.advanceTimersByTime(1000);
    expect(one.sim.update).toHaveBeenCalled();
  });

  test("never moves with less motion", () => {
    document.documentElement.setAttribute("data-motion", "less");
    const one = joined(toy(), true);
    liven(one, 1000);
    vi.advanceTimersByTime(2000);
    expect(one.sim.update).not.toHaveBeenCalled();
  });

  test("gives a still mascot a moment now and then, asleep ones too", () => {
    pickWith(() => 0);
    const asleep = joined(toy("sleeping"));
    vi.advanceTimersByTime(2100);
    expect(asleep.sim.update).toHaveBeenCalled();
  });

  test("gives no moment to a still picture", () => {
    pickWith(() => 0);
    const picture = joined({ ...toy(), held: () => true });
    vi.advanceTimersByTime(4100);
    expect(picture.sim.update).not.toHaveBeenCalled();
  });

  test("never has more than two still mascots in a moment at once", () => {
    const all = [joined(toy()), joined(toy()), joined(toy()), joined(toy())];
    liven(all[0] as FakeToy, 10000);
    liven(all[1] as FakeToy, 10000);
    pickWith(() => 0);
    vi.advanceTimersByTime(4100);
    expect(all[2]?.sim.update).not.toHaveBeenCalled();
    expect(all[3]?.sim.update).not.toHaveBeenCalled();
  });

  test("forgets a mascot that leaves, and stops when none is left", () => {
    const one = toy();
    const leave = join(one, true);
    vi.advanceTimersByTime(200);
    leave();
    const steps = one.sim.update.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(one.sim.update.mock.calls.length).toBe(steps);
    expect(vi.getTimerCount()).toBe(0);
  });
});

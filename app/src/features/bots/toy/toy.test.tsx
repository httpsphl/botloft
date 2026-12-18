import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { type BotAvatarPose, drawBotAvatarFrame } from "bot-avatars";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MakerToy } from "./MakerToy";
import { poke } from "./motion/moments";
import { drawHeld } from "./motion/propArt";
import { ToyRig } from "./motion/rig";
import { ToyAvatar } from "./ToyAvatar";
import { pickWith } from "./toyClock";

vi.mock("bot-avatars", async (original) => ({
  ...(await original<typeof import("bot-avatars")>()),
  drawBotAvatarFrame: vi.fn(),
}));
vi.mock("./motion/propArt", () => ({ drawHeld: vi.fn() }));

const draws = vi.mocked(drawBotAvatarFrame);
const holds = vi.mocked(drawHeld);
/** The pose of every drawing: the rig's own is one object that moves on. */
let poses: BotAvatarPose[] = [];

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
  pickWith(() => 1);
  // jsdom draws nothing: a canvas context and Path2D that only take the calls.
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    setTransform: () => {},
  } as unknown as CanvasRenderingContext2D);
  draws.mockClear();
  holds.mockClear();
  poses = [];
  draws.mockImplementation((_g, _size, pose) => {
    poses.push({ ...pose, w: [...pose.w] });
  });
});

afterEach(() => {
  // Unmounted while the fake clock still runs, so each toy leaves the clock.
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  pickWith(Math.random);
});

describe("the toy mascot", () => {
  test("sits in its size, its canvas a little larger for hops and leans", () => {
    const { container } = render(
      <ToyAvatar color="#5ec8ff" size={40} mood="awake" shape="cloud" />,
    );
    const toy = container.querySelector<HTMLElement>("span[data-shape='cloud']");
    expect(toy?.style.width).toBe("40px");
    expect(toy?.getAttribute("aria-hidden")).toBe("true");
    expect(toy?.dataset.mood).toBe("awake");
    expect(container.querySelector("canvas")?.style.width).toBe("60px");
  });

  test("is drawn at once, then with its plush when idle, and on and on while it works", () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="awake" />);
    // At once as a moving toy, so nothing is baked yet (toyBake.ts)...
    expect(draws).toHaveBeenCalledTimes(1);
    expect(draws.mock.calls[0]?.[3].still).toBe(false);
    act(() => vi.advanceTimersByTime(1000));
    // ...then once more, still, with its material, and no more.
    expect(draws).toHaveBeenCalledTimes(2);
    expect(draws.mock.calls[1]?.[3].still).toBe(true);
    rerender(<ToyAvatar color="#5ec8ff" mood="working" />);
    act(() => vi.advanceTimersByTime(1000));
    expect(draws.mock.calls.length).toBeGreaterThan(20);
  });

  test("works at its laptop, with no hop, no spin and no laughing eyes", () => {
    render(<ToyAvatar color="#5ec8ff" mood="working" doing="write" size={42} />);
    act(() => vi.advanceTimersByTime(6000));
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("laptop");
    expect(poses.length).toBeGreaterThan(150);
    for (const pose of poses) {
      expect(pose.y).toBeGreaterThan(-8);
      expect(Math.abs(pose.yaw)).toBeLessThan(0.9);
      expect(pose.laugh).toBe(0);
    }
  });

  test("puts the laptop away and holds still again once its work is done", () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="working" doing="run" />);
    act(() => vi.advanceTimersByTime(2000));
    rerender(<ToyAvatar color="#5ec8ff" mood="idle" />);
    act(() => vi.advanceTimersByTime(12000));
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
    // Asleep: its eyes shut.
    expect(poses.at(-1)?.w[2]).toBeCloseTo(1, 1);
    const before = draws.mock.calls.length;
    holds.mockClear();
    act(() => vi.advanceTimersByTime(3000));
    expect(draws.mock.calls.length).toBe(before);
    expect(holds).not.toHaveBeenCalled();
  });

  test("cheers when its work is done, but not when it only finished starting up", () => {
    const play = vi.spyOn(ToyRig.prototype, "play");
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="working" />);
    rerender(<ToyAvatar color="#5ec8ff" mood="idle" />);
    expect(play).toHaveBeenCalledTimes(1);
    poses = [];
    act(() => vi.advanceTimersByTime(1500));
    expect(poses.some((pose) => pose.laugh > 0.5)).toBe(true);

    cleanup();
    const next = render(<ToyAvatar color="#5ec8ff" mood="working" starting />);
    next.rerender(<ToyAvatar color="#5ec8ff" mood="idle" />);
    poses = [];
    act(() => vi.advanceTimersByTime(1500));
    expect(poses.length).toBeGreaterThan(20);
    expect(poses.every((pose) => pose.laugh < 0.1)).toBe(true);
  });

  test("holds a still mascot in its mood without moving, at its work if it works", () => {
    render(<ToyAvatar color="#5ec8ff" mood="working" size={40} still />);
    act(() => vi.advanceTimersByTime(1000));
    // The stand-in, then its plush: no motion.
    expect(draws).toHaveBeenCalledTimes(2);
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("laptop");
  });

  test("holds nothing where it is too small to tell what", () => {
    render(<ToyAvatar color="#5ec8ff" mood="working" size={14} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(holds).not.toHaveBeenCalled();
  });

  test("is crisp unless it is given another finish", () => {
    render(<ToyAvatar color="#5ec8ff" mood="awake" />);
    const config = draws.mock.calls[0]?.[3];
    expect(config?.shading).toBe("crisp");
    expect(config?.typeKey).toMatch(/-crisp$/);
  });

  test("draws again at once with a new look", () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="awake" />);
    rerender(<ToyAvatar color="#ff7a59" mood="awake" />);
    expect(draws).toHaveBeenCalledTimes(2);
  });

  test("shows its face on the rig's pose and shakes once when worried", () => {
    const { container, rerender } = render(
      <ToyAvatar color="#5ec8ff" mood="awake" face="sleepy" />,
    );
    expect(poses.at(-1)?.eyeOpen).toBeLessThan(0.5);
    rerender(<ToyAvatar color="#5ec8ff" mood="awake" face="worried" />);
    expect(container.querySelector(".toy")?.getAttribute("data-face")).toBe("worried");
    draws.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    // Its eyes dart while it is worried, so it moves.
    expect(draws.mock.calls.length).toBeGreaterThan(20);
    // For as long as the face lasts: a second failure keeps the worry on.
    act(() => vi.advanceTimersByTime(6000));
    draws.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    expect(draws.mock.calls.length).toBeGreaterThan(20);
    rerender(<ToyAvatar color="#5ec8ff" mood="awake" />);
    act(() => vi.advanceTimersByTime(500));
    draws.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    expect(draws).not.toHaveBeenCalled();
  });

  test("glances at another mascot while it is told to, then faces front again", () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="awake" size={40} />);
    act(() => vi.advanceTimersByTime(1200));
    rerender(<ToyAvatar color="#5ec8ff" mood="awake" size={40} gaze={{ x: 0.8, y: 0 }} />);
    act(() => vi.advanceTimersByTime(800));
    expect(poses.at(-1)?.yaw).toBeGreaterThan(0.15);
    rerender(<ToyAvatar color="#5ec8ff" mood="awake" size={40} gaze={null} />);
    act(() => vi.advanceTimersByTime(3000));
    expect(Math.abs(poses.at(-1)?.yaw ?? 1)).toBeLessThan(0.05);
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
  });

  test("a still picture takes no click and makes no small move; let go, it works on from there", () => {
    const play = vi.spyOn(ToyRig.prototype, "play");
    const { container, rerender } = render(
      <ToyAvatar color="#5ec8ff" mood="working" doing="write" still />,
    );
    fireEvent.click(container.querySelector(".toy") as HTMLElement);
    pickWith(() => 0);
    act(() => vi.advanceTimersByTime(6000));
    expect(play).not.toHaveBeenCalled();
    poses = [];
    rerender(<ToyAvatar color="#5ec8ff" mood="working" doing="write" />);
    act(() => vi.advanceTimersByTime(1000));
    expect(poses.length).toBeGreaterThan(20);
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("laptop");
  });

  test("hangs its lids when tired", () => {
    render(<ToyAvatar color="#5ec8ff" mood="tired" />);
    expect(poses.at(-1)?.eyeOpen).toBeLessThan(0.6);
  });

  test("draws the Maker as its white sparkle, marked to be outlined on light", () => {
    const { container } = render(<MakerToy mood="awake" size={32} />);
    expect(container.querySelector(".toy")?.getAttribute("data-maker")).toBe("true");
    const config = draws.mock.calls.at(-1)?.[3];
    expect(config?.color).toBe("#ffffff");
    expect(config?.typeKey).toContain("maker-sparkle");
    expect(config?.sheen).toBeGreaterThan(0.5);
  });

  test("turns to a cursor near it, lets go when it leaves, and starts when clicked", () => {
    const play = vi.spyOn(ToyRig.prototype, "play");
    const pointer = vi.spyOn(ToyRig.prototype, "setPointer");
    const { container } = render(<ToyAvatar color="#5ec8ff" mood="awake" size={40} />);
    const toy = container.querySelector(".toy") as HTMLElement;
    vi.spyOn(toy, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 40, 40));
    act(() => vi.advanceTimersByTime(100));
    fireEvent.pointerMove(document, { clientX: 150, clientY: 124 });
    expect(pointer).toHaveBeenLastCalledWith(expect.any(Number), expect.any(Number), 1);
    act(() => vi.advanceTimersByTime(100));
    fireEvent.pointerMove(document, { clientX: 900, clientY: 900 });
    expect(pointer).toHaveBeenLastCalledWith(0, 0, 0);
    fireEvent.click(toy);
    expect(play).toHaveBeenCalledExactlyOnceWith(poke);
  });

  test("holds still looking at a cursor that rests near it, and faces front once it leaves", () => {
    const { container } = render(<ToyAvatar color="#5ec8ff" mood="awake" size={40} />);
    const toy = container.querySelector(".toy") as HTMLElement;
    vi.spyOn(toy, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 40, 40));
    act(() => vi.advanceTimersByTime(100));
    fireEvent.pointerMove(document, { clientX: 150, clientY: 124 });
    // The cursor rests: it comes to rest on the cursor, and is drawn still.
    act(() => vi.advanceTimersByTime(4000));
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
    expect(poses.at(-1)?.yaw).toBeGreaterThan(0.2);
    const held = draws.mock.calls.length;
    act(() => vi.advanceTimersByTime(2000));
    expect(draws.mock.calls.length).toBe(held);
    fireEvent.pointerMove(document, { clientX: 900, clientY: 900 });
    act(() => vi.advanceTimersByTime(4000));
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
    expect(Math.abs(poses.at(-1)?.yaw ?? 1)).toBeLessThan(0.05);
  });

  test("a mascot held in a pose looks there from its first drawing", () => {
    render(<ToyAvatar color="#5ec8ff" mood="awake" size={64} still pose={{ x: 0.4, y: -0.4 }} />);
    expect(poses[0]?.yaw).toBeGreaterThan(0.1);
    // The point is above it: head and eyes go up (the package's `lookY` is negative up the screen).
    expect(poses[0]?.pitch).toBeGreaterThan(0.05);
    expect(poses[0]?.lookY).toBeLessThan(-1);
  });
});

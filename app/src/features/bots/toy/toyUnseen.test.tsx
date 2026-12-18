import { act, cleanup, render } from "@testing-library/react";
import { type BotAvatarPose, drawBotAvatarFrame } from "bot-avatars";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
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

/** Lets what watches the page's root hear of a change: jsdom tells it in a microtask. */
const heard = (): Promise<void> =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
  pickWith(() => 1);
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
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  pickWith(Math.random);
  document.documentElement.removeAttribute("data-motion");
  document.documentElement.removeAttribute("data-blurred");
});

describe("a toy mascot nobody would see move", () => {
  test("with less motion it changes pose at once, without moving", () => {
    document.documentElement.setAttribute("data-motion", "less");
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="idle" size={40} />);
    act(() => vi.advanceTimersByTime(500));
    draws.mockClear();
    rerender(<ToyAvatar color="#5ec8ff" mood="working" doing="read" size={40} />);
    act(() => vi.advanceTimersByTime(2000));
    expect(draws).toHaveBeenCalledTimes(1);
    expect(draws.mock.calls[0]?.[3].still).toBe(true);
    expect(poses.at(-1)?.w[2]).toBeLessThan(0.1);
    // Reading, the thing in its hands is a book.
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("book");
  });

  test("a change nobody saw plays nothing late: it is in its new pose when the window is back", async () => {
    const play = vi.spyOn(ToyRig.prototype, "play");
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="working" />);
    act(() => vi.advanceTimersByTime(500));
    document.documentElement.setAttribute("data-blurred", "");
    act(() => vi.advanceTimersByTime(200));
    // It stopped at its work, as a still picture.
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("laptop");
    rerender(<ToyAvatar color="#5ec8ff" mood="idle" />);
    act(() => vi.advanceTimersByTime(2500));
    expect(play).not.toHaveBeenCalled();
    expect(poses.at(-1)?.w[2]).toBeCloseTo(1, 1);
    document.documentElement.removeAttribute("data-blurred");
    await heard();
    poses = [];
    act(() => vi.advanceTimersByTime(3000));
    // No cheer for work that ended while nobody looked.
    expect(poses.every((pose) => pose.laugh < 0.1 && pose.y > -1)).toBe(true);
  });

  test("a new task nobody sees draws nothing, and is what it works at when the window is back", async () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="working" doing="write" />);
    act(() => vi.advanceTimersByTime(500));
    document.documentElement.setAttribute("data-blurred", "");
    act(() => vi.advanceTimersByTime(200));
    draws.mockClear();
    rerender(<ToyAvatar color="#5ec8ff" mood="working" doing="think" />);
    act(() => vi.advanceTimersByTime(5000));
    expect(draws).not.toHaveBeenCalled();
    document.documentElement.removeAttribute("data-blurred");
    await heard();
    poses = [];
    act(() => vi.advanceTimersByTime(4000));
    expect(poses.length).toBeGreaterThan(100);
    // Thinking, it leans back and looks up (the package's `lookY` is negative up the screen).
    expect(poses.at(-1)?.pitch).toBeGreaterThan(0.05);
    expect(holds.mock.calls.at(-1)?.[3].prop).toBe("laptop");
  });
});

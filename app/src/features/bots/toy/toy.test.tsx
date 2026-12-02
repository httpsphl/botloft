import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { BotAvatarSim, drawBotAvatarFrame } from "bot-avatars";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MakerToy } from "./MakerToy";
import { ToyAvatar } from "./ToyAvatar";
import { pickWith } from "./toyClock";

vi.mock("bot-avatars", async (original) => ({
  ...(await original<typeof import("bot-avatars")>()),
  drawBotAvatarFrame: vi.fn(),
}));

const draws = vi.mocked(drawBotAvatarFrame);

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
});

afterEach(() => {
  // Unmounted while the fake clock still runs, so each toy leaves the clock.
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  pickWith(Math.random);
});

describe("the toy mascot", () => {
  test("sits in its size, its canvas a little larger for hops and turns", () => {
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

  test("cheers with a hop and a turn when its work is done", () => {
    const poke = vi.spyOn(BotAvatarSim.prototype, "poke");
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="working" />);
    rerender(<ToyAvatar color="#5ec8ff" mood="idle" />);
    expect(poke).toHaveBeenCalledTimes(1);
  });

  test("holds a still mascot in its mood without moving", () => {
    render(<ToyAvatar color="#5ec8ff" mood="working" still />);
    act(() => vi.advanceTimersByTime(1000));
    // The stand-in, then its plush: no motion.
    expect(draws).toHaveBeenCalledTimes(2);
  });

  test("is velvet unless it is given another finish", () => {
    render(<ToyAvatar color="#5ec8ff" mood="awake" />);
    const config = draws.mock.calls[0]?.[3];
    expect(config?.shading).toBe("fabric");
    expect(config?.typeKey).toMatch(/-velvet$/);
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
    const pose = draws.mock.calls.at(-1)?.[2];
    expect(pose?.eyeOpen).toBeLessThan(0.5);
    rerender(<ToyAvatar color="#5ec8ff" mood="awake" face="worried" />);
    expect(container.querySelector(".toy")?.getAttribute("data-face")).toBe("worried");
    draws.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    // Its eyes dart while it is worried, so it moves.
    expect(draws.mock.calls.length).toBeGreaterThan(20);
  });

  test("hangs its lids when tired", () => {
    render(<ToyAvatar color="#5ec8ff" mood="tired" />);
    expect(draws.mock.calls.at(-1)?.[2].eyeOpen).toBeLessThan(0.6);
  });

  test("draws the Maker as its white sparkle, marked to be outlined on light", () => {
    const { container } = render(<MakerToy mood="awake" size={32} />);
    expect(container.querySelector(".toy")?.getAttribute("data-maker")).toBe("true");
    const config = draws.mock.calls.at(-1)?.[3];
    expect(config?.color).toBe("#ffffff");
    expect(config?.typeKey).toContain("maker-sparkle");
    expect(config?.sheen).toBeGreaterThan(0.5);
  });

  test("turns to a cursor near it, lets go when it leaves, and hops when clicked", () => {
    const poke = vi.spyOn(BotAvatarSim.prototype, "poke");
    const pointer = vi.spyOn(BotAvatarSim.prototype, "setPointer");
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
    expect(poke).toHaveBeenCalledTimes(1);
  });

  test("holds still looking at a cursor that rests near it, and faces front once it leaves", () => {
    const pointer = vi.spyOn(BotAvatarSim.prototype, "setPointer");
    const { container } = render(<ToyAvatar color="#5ec8ff" mood="awake" size={40} />);
    const toy = container.querySelector(".toy") as HTMLElement;
    vi.spyOn(toy, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 40, 40));
    act(() => vi.advanceTimersByTime(100));
    fireEvent.pointerMove(document, { clientX: 150, clientY: 124 });
    // The cursor rests: its moment ends on the cursor, and it is drawn still.
    act(() => vi.advanceTimersByTime(4000));
    const [x, , strength] = pointer.mock.calls.at(-1) ?? [];
    expect(x).toBeGreaterThan(0);
    expect(strength).toBe(1);
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
    fireEvent.pointerMove(document, { clientX: 900, clientY: 900 });
    act(() => vi.advanceTimersByTime(4000));
    expect(pointer).toHaveBeenLastCalledWith(0, 0, 1);
    expect(draws.mock.calls.at(-1)?.[3].still).toBe(true);
  });
});

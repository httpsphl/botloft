import { act, render } from "@testing-library/react";
import { BotAvatarSim, drawBotAvatarFrame } from "bot-avatars";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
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

  test("is drawn once while awake, and on and on while it works", () => {
    const { rerender } = render(<ToyAvatar color="#5ec8ff" mood="awake" />);
    act(() => vi.advanceTimersByTime(1000));
    expect(draws).toHaveBeenCalledTimes(1);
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
    expect(draws).toHaveBeenCalledTimes(1);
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
});

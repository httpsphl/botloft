import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Doing } from "./doing";
import { TASK_MS, THINK_MS, useSteadyDoing, waitFor } from "./steadyDoing";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("what a mascot's body shows its agent doing", () => {
  test("waits for the task before it, and longer to think", () => {
    expect(waitFor("read", 0)).toBe(TASK_MS);
    expect(waitFor("read", TASK_MS + 1)).toBe(0);
    expect(waitFor("think", TASK_MS + 1)).toBe(THINK_MS);
  });

  test("a task it showed up with stays its time too", () => {
    const { result, rerender } = renderHook(({ doing }) => useSteadyDoing(doing), {
      initialProps: { doing: "read" as Doing | null },
    });
    pass(1000);
    rerender({ doing: "write" });
    pass(TASK_MS - 1000 - 2);
    expect(result.current).toBe("read");
    pass(4);
    expect(result.current).toBe("write");
  });

  test("starts and stops with the work, at once", () => {
    const { result, rerender } = renderHook(({ doing }) => useSteadyDoing(doing), {
      initialProps: { doing: null as Doing | null },
    });
    rerender({ doing: "write" });
    expect(result.current).toBe("write");
    rerender({ doing: null });
    expect(result.current).toBeNull();
  });

  test("stays with its task through the short thoughts between tools", () => {
    const { result, rerender } = renderHook(({ doing }) => useSteadyDoing(doing), {
      initialProps: { doing: null as Doing | null },
    });
    rerender({ doing: "write" });
    pass(TASK_MS);
    for (let round = 0; round < 5; round++) {
      rerender({ doing: "think" });
      pass(800);
      expect(result.current).toBe("write");
      rerender({ doing: "write" });
      pass(300);
    }
    rerender({ doing: "think" });
    pass(THINK_MS);
    expect(result.current).toBe("think");
  });

  test("shows the latest of several quick tasks, once the first had its time", () => {
    const { result, rerender } = renderHook(({ doing }) => useSteadyDoing(doing), {
      initialProps: { doing: null as Doing | null },
    });
    rerender({ doing: "write" });
    pass(500);
    rerender({ doing: "read" });
    pass(500);
    rerender({ doing: "search" });
    pass(500);
    expect(result.current).toBe("write");
    pass(TASK_MS - 1500);
    expect(result.current).toBe("search");
  });
});

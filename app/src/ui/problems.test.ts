import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  clearProblems,
  LINE_MAX,
  PROBLEMS_KEPT,
  problemOf,
  problems,
  recordProblem,
  wasRecorded,
} from "./problems";

beforeEach(() => {
  sessionStorage.clear();
  clearProblems();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** An error whose stack has the given lines under its header, as V8 writes it. */
function withStack(message: string, count: number): Error {
  const error = new TypeError(message);
  const frames = Array.from(
    { length: count },
    (_, index) => `    at frame${index} (app.js:${index}:1)`,
  );
  error.stack = [`TypeError: ${message}`, ...frames].join("\n");
  return error;
}

describe("the window's problems", () => {
  test("keep the last five, newest first", () => {
    for (let n = 1; n <= 7; n++) {
      recordProblem(new Error(`problem ${n}`), "", "area");
    }
    const kept = problems();
    expect(kept).toHaveLength(PROBLEMS_KEPT);
    expect(kept.map((problem) => problem.message)).toEqual([
      "problem 7",
      "problem 6",
      "problem 5",
      "problem 4",
      "problem 3",
    ]);
  });

  test("say when, where, and the error's name and message", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
    recordProblem(new RangeError("too far"), "", "panel");
    expect(problems()[0]).toMatchObject({
      at: 1_800_000_000_000,
      layer: "panel",
      name: "RangeError",
      message: "too far",
    });
  });

  test("cut the stack at 10 lines, the component stack at 15 and each line at 300 characters", () => {
    const error = withStack("deep", 40);
    const components = Array.from({ length: 30 }, (_, index) => `    in Part${index}`).join("\n");
    const problem = problemOf(error, components, "screen", 1);
    expect(problem.stack).toHaveLength(10);
    // The header line that repeats the message is not kept.
    expect(problem.stack[0]).toBe("at frame0 (app.js:0:1)");
    expect(problem.componentStack).toHaveLength(15);
    expect(problem.componentStack[0]).toBe("in Part0");

    const long = new Error("x".repeat(1000));
    long.stack = `Error: ${"x".repeat(1000)}\n    at ${"y".repeat(1000)}`;
    const cut = problemOf(long, "", "row", 1);
    expect(cut.message).toHaveLength(LINE_MAX);
    expect(cut.stack[0]).toHaveLength(LINE_MAX);
  });

  test("never end a cut on half of an emoji, also in what was stored", async () => {
    // The emoji takes units 299 and 300: the cut at 300 would keep only its first half.
    const text = `${"x".repeat(299)}😀 and more`;
    const error = new Error(text);
    error.stack = `Error: ${text}\n    at ${"y".repeat(296)}😀 (app.js:1:1)`;
    const problem = problemOf(error, "", "row", 1);
    expect(problem.message).toBe("x".repeat(299));
    expect(problem.stack[0]).toHaveLength(LINE_MAX - 1);
    expect(problem.stack[0]).not.toMatch(/[\uD800-\uDBFF]$/);

    const stored = {
      at: 1,
      layer: "piece",
      name: "Error",
      message: text,
      stack: [text],
      componentStack: [text],
    };
    sessionStorage.setItem("botloft.problems", JSON.stringify([stored]));
    vi.resetModules();
    const [read] = (await import("./problems")).problems();
    expect(read?.layer).toBe("piece");
    expect(read?.message).toBe("x".repeat(299));
    expect(read?.stack[0]).toBe("x".repeat(299));
    expect(read?.componentStack[0]).toBe("x".repeat(299));
  });

  test("take folder paths out of the name, the message and the stacks, but keep URLs", () => {
    const message = "There is no file at C:\\Users\\Ana Lima\\notes\\a b.txt";
    const error = new Error(message);
    error.stack = [
      `Error: ${message}`,
      "    at render (http://tauri.localhost/assets/index-abc.js:1:2345)",
      "    at load (/home/ana/app/x.js:1:2)",
    ].join("\n");
    recordProblem(error, "    in Panel (at C:/Users/Ana Lima/src/Panel.tsx:3:4)", "panel");
    const problem = problems()[0];
    expect(problem?.message).toBe("There is no file at <path>");
    expect(problem?.stack).toEqual([
      "at render (http://tauri.localhost/assets/index-abc.js:1:2345)",
      "at load (<path>",
    ]);
    expect(problem?.componentStack).toEqual(["in Panel (at <path>"]);
    expect(JSON.stringify(problems())).not.toContain("Ana");
  });

  test("keep what is not an Error as plain text", () => {
    recordProblem("a string was thrown", "", "background");
    expect(problems()[0]).toMatchObject({
      name: "NonError",
      message: "a string was thrown",
      stack: [],
    });
  });

  test("remember the error objects they recorded", () => {
    const error = new Error("seen");
    expect(wasRecorded(error)).toBe(false);
    recordProblem(error, "", "area");
    expect(wasRecorded(error)).toBe(true);
    expect(wasRecorded("seen")).toBe(false);
  });

  test("survive a reload of the page", async () => {
    recordProblem(withStack("before the reload", 3), "    in Screen", "screen");
    vi.resetModules();
    const fresh = await import("./problems");
    expect(fresh.problems()).toEqual(problems());
    expect(fresh.problems()[0]?.message).toBe("before the reload");
  });

  test("start empty when the stored data is bad", async () => {
    for (const bad of ["not json", '{"a":1}', "[1,2]", '[{"at":"now"}]']) {
      sessionStorage.setItem("botloft.problems", bad);
      vi.resetModules();
      const fresh = await import("./problems");
      expect(fresh.problems()).toEqual([]);
    }
  });

  test("keep the good ones and cap what was stored", async () => {
    const good = {
      at: 1,
      layer: "row",
      name: "Error",
      message: "m",
      stack: ["a"],
      componentStack: [],
    };
    sessionStorage.setItem(
      "botloft.problems",
      JSON.stringify([good, { ...good, layer: "somewhere" }, ...Array(9).fill(good)]),
    );
    vi.resetModules();
    const fresh = await import("./problems");
    expect(fresh.problems()).toHaveLength(PROBLEMS_KEPT);
  });

  test("work in memory when the storage is full or missing", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    recordProblem(new Error("no room"), "", "area");
    expect(problems()[0]?.message).toBe("no room");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(() => clearProblems()).not.toThrow();
  });

  test("are forgotten on clear, also in the storage", async () => {
    recordProblem(new Error("gone soon"), "", "area");
    clearProblems();
    expect(problems()).toEqual([]);
    expect(sessionStorage.getItem("botloft.problems")).toBeNull();
    vi.resetModules();
    expect((await import("./problems")).problems()).toEqual([]);
  });
});

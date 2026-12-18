import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { watchBackground } from "./background";
import { clearProblems, problems, recordProblem } from "./problems";

let target: EventTarget;
let stop: () => void;

beforeEach(() => {
  sessionStorage.clear();
  clearProblems();
  target = new EventTarget();
  stop = watchBackground(target);
});

afterEach(() => stop());

function fail(error: unknown, message = ""): void {
  target.dispatchEvent(new ErrorEvent("error", { error, message }));
}

function reject(reason: unknown): void {
  target.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
}

describe("errors outside the drawing", () => {
  test("an uncaught error is kept as a background problem", () => {
    fail(new TypeError("a timer broke"), "Uncaught TypeError: a timer broke");
    expect(problems()).toHaveLength(1);
    expect(problems()[0]).toMatchObject({
      layer: "background",
      name: "TypeError",
      message: "a timer broke",
    });
  });

  test("a promise nobody waited for is kept too, whatever it was rejected with", () => {
    reject(new Error("a promise failed"));
    reject("just words");
    expect(problems().map((problem) => problem.message)).toEqual([
      "just words",
      "a promise failed",
    ]);
  });

  test("what a boundary already recorded is not recorded again", () => {
    const error = new Error("drawing broke");
    recordProblem(error, "    in Screen", "screen");
    fail(error, "Uncaught Error: drawing broke");
    reject(error);
    expect(problems()).toHaveLength(1);
    expect(problems()[0]?.layer).toBe("screen");
  });

  test("the browser's ResizeObserver notices are not problems", () => {
    fail(null, "ResizeObserver loop completed with undelivered notifications.");
    fail(new Error("ResizeObserver loop limit exceeded"));
    expect(problems()).toEqual([]);
  });

  test("an empty script error is ignored", () => {
    fail(null, "");
    expect(problems()).toEqual([]);
  });

  test("stops listening when told to", () => {
    stop();
    fail(new Error("after stop"));
    reject(new Error("after stop"));
    expect(problems()).toEqual([]);
  });
});

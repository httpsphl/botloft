import { describe, expect, test } from "vitest";
import { isoDay, stamp } from "./format";

describe("times for a saved file", () => {
  test("the day is the local one, even near midnight", () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe("2026-01-05");
    expect(isoDay(new Date(2026, 11, 14, 0, 1).getTime())).toBe("2026-12-14");
  });

  test("a stamp has the year and the time", () => {
    const text = stamp(new Date(2026, 11, 14, 19, 2).getTime());
    expect(text).toContain("2026");
    expect(text).toMatch(/0?7:02|19:02/);
  });
});

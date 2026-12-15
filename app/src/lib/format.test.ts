// fileSize picks its unit and its digits from the rounded number; the day
// and the stamp of a saved file are local.

import { describe, expect, test } from "vitest";
import { fileSize, isoDay, stamp } from "./format";

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

describe("fileSize", () => {
  test("small sizes", () => {
    expect(fileSize(912)).toBe("912 B");
    expect(fileSize(48 * KB)).toBe("48 KB");
    expect(fileSize(3.4 * MB)).toBe("3.4 MB");
    expect(fileSize(512 * MB)).toBe("512 MB");
  });

  test("a decimal below 10 MB, whole after; judged on the rounded number", () => {
    expect(fileSize(9.94 * MB)).toBe("9.9 MB");
    expect(fileSize(9.96 * MB)).toBe("10 MB");
  });

  test("a size that rounds up to 1024 goes to the next unit", () => {
    expect(fileSize(1023.7 * KB)).toBe("1.0 MB");
    expect(fileSize(1023.7 * MB)).toBe("1.0 GB");
  });

  test("a decimal below 100 GB, whole from there", () => {
    expect(fileSize(16 * GB)).toBe("16.0 GB");
    expect(fileSize(4 * GB)).toBe("4.0 GB");
    expect(fileSize(99.94 * GB)).toBe("99.9 GB");
    expect(fileSize(99.95 * GB)).toBe("100 GB");
    expect(fileSize(100 * GB)).toBe("100 GB");
    expect(fileSize(371 * GB)).toBe("371 GB");
  });

  test("terabytes", () => {
    expect(fileSize(1023.4 * GB)).toBe("1023 GB");
    expect(fileSize(1023.9 * GB)).toBe("1.0 TB");
    expect(fileSize(1.5 * 1024 * GB)).toBe("1.5 TB");
    expect(fileSize(2048 * GB)).toBe("2.0 TB");
  });
});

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

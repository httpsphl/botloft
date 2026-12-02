import { describe, expect, it } from "vitest";
import { MAKER_LIGHT, MAKER_OUTLINE } from "./makerLook";

const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("the Maker's sparkle", () => {
  it("fits the package's box, its small sparkle above the big one", () => {
    for (const path of [MAKER_OUTLINE.path, MAKER_OUTLINE.parts ?? ""]) {
      const all = numbers(path);
      expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...all)).toBeLessThanOrEqual(100);
    }
    const tops = (path: string) => Math.min(...numbers(path).filter((_, i) => i % 2 === 1));
    expect(tops(MAKER_OUTLINE.parts ?? "")).toBeLessThan(tops(MAKER_OUTLINE.path));
    expect(MAKER_OUTLINE.faceY).toBeGreaterThan(50);
  });

  it("is lit to shine, with a satin sheen and a bright rim", () => {
    expect(MAKER_LIGHT.sheen).toBeGreaterThan(0.5);
    expect(MAKER_LIGHT.rim).toBeGreaterThan(1);
  });
});

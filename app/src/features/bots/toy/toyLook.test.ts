import { beforeAll, describe, expect, test } from "vitest";
import { toHsl } from "../retint";
import {
  drawConfig,
  FINISHES,
  NO_WEAR,
  outlineOf,
  TOY_SHAPES,
  toyColor,
  toyState,
} from "./toyLook";

beforeAll(() => {
  // jsdom has no Path2D: the settings only carry it to the renderer.
  if (typeof Path2D === "undefined") {
    (globalThis as { Path2D?: unknown }).Path2D = class {
      constructor(readonly d?: string) {}
    };
  }
});

describe("the toy mascot's look", () => {
  test("maps our moods onto the renderer's three states", () => {
    expect(toyState("working")).toBe("working");
    expect(toyState("idle")).toBe("sleeping");
    expect(toyState("sleeping")).toBe("sleeping");
    for (const mood of ["awake", "waiting", "tired", undefined] as const) {
      expect(toyState(mood)).toBe("default");
    }
  });

  test("keeps the agent's hue, a little more saturated, and the Maker white", () => {
    const [h, s] = toHsl("#5ec8ff");
    const [h2, s2] = toHsl(toyColor("#5ec8ff"));
    expect(h2).toBeCloseTo(h, 0);
    expect(s2).toBeGreaterThanOrEqual(s);
    expect(toyColor("#ffffff")).toBe("#ffffff");
  });

  test.each(TOY_SHAPES)("%s has an outline and a face inside its box", (shape) => {
    const outline = outlineOf(shape);
    expect(outline.path).toMatch(/^M/);
    expect(outline.faceX).toBeGreaterThan(20);
    expect(outline.faceX).toBeLessThan(80);
    expect(outline.faceY).toBeGreaterThan(20);
    expect(outline.faceY).toBeLessThan(80);
  });

  test("draws the flame from our own artwork, its drop as a part behind it", () => {
    const flame = outlineOf("flame");
    expect(flame.parts).toMatch(/^M/);
    const numbers = flame.path.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThanOrEqual(100);
    // The eyes sit low on the body, as on the flame.
    expect(flame.faceY).toBeGreaterThan(50);
  });

  test("lights plush and plastic each its own way, and dresses it", () => {
    const look = {
      shape: "star" as const,
      color: "#ffcf3f",
      wear: { ...NO_WEAR, hat: "beret" as const },
      face: "eyes" as const,
      theme: "light" as const,
    };
    const plush = drawConfig({ ...look, finish: "fabric" }, true, 2);
    expect(plush.shading).toBe("fabric");
    expect(plush.fur).toBeDefined();
    expect(plush.still).toBe(true);
    expect(plush.dpr).toBe(2);
    expect(plush.theme).toBe("light");
    expect(plush.wear).toMatchObject({ hat: "beret", fabric: true });
    const plastic = drawConfig({ ...look, finish: "plastic" }, false, 1);
    expect(plastic.fur).toBeUndefined();
    expect(plastic.wear).toMatchObject({ fabric: false });
    expect(plastic.typeKey).not.toBe(
      drawConfig({ ...look, shape: "cat", finish: "plastic" }, false, 1).typeKey,
    );
  });

  test("draws the furs as plush with their own pile, the rest smooth", () => {
    const look = {
      shape: "circle" as const,
      color: "#5ec8ff",
      wear: NO_WEAR,
      face: "eyes" as const,
      theme: "dark" as const,
    };
    const of = (finish: (typeof FINISHES)[number]) => drawConfig({ ...look, finish }, true, 1);
    for (const fur of ["fabric", "velvet", "shaggy"] as const) {
      expect(of(fur).shading).toBe("fabric");
      expect(of(fur).wear).toMatchObject({ fabric: true });
    }
    expect(of("velvet").fur?.length).toBeLessThan(of("fabric").fur?.length ?? 0);
    expect(of("shaggy").fur?.length).toBeGreaterThan(of("fabric").fur?.length ?? 0);
    for (const smooth of ["smooth", "crisp", "flat", "plastic"] as const) {
      expect(of(smooth).shading).toBe(smooth);
      expect(of(smooth).fur).toBeUndefined();
    }
    // Each finish keeps its own baked material.
    expect(new Set(FINISHES.map((finish) => of(finish).typeKey)).size).toBe(FINISHES.length);
  });
});

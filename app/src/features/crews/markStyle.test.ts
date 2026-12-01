import { describe, expect, test } from "vitest";
import { AVATAR_PALETTE } from "../../lib/protocol.gen";
import { crewColor, DARK_TILE, initialOf, inkOn, LIGHT_TILE, logoBackdrop } from "./markStyle";

describe("a crew's mark", () => {
  test("a crew without a color gets one of the palette's, the same every time", () => {
    const color = crewColor({ id: "crw_01ABC", color: null });
    expect(AVATAR_PALETTE).toContain(color);
    expect(crewColor({ id: "crw_01ABC", color: null })).toBe(color);
    expect(crewColor({ id: "crw_01ABC", color: "#123456" })).toBe("#123456");
  });

  test("the initial is the first letter the eye sees", () => {
    expect(initialOf("  ágora")).toBe("Á");
    expect(initialOf("🔥 Fogo")).toBe("🔥");
    expect(initialOf("")).toBe("?");
  });

  test("the initial reads on light and dark colors", () => {
    expect(inkOn("#FFE45C")).toBe("#111114");
    expect(inkOn("#1E3A8A")).toBe("#FFFFFF");
  });

  test("the logo's background follows the owner's choice, else its tone", () => {
    const crew = { id: "crw_1", color: "#FF7A59", logoBackground: null };
    const logo = (tone: "opaque" | "dark" | "light") => ({ tone, updatedAt: 1 });
    expect(logoBackdrop({ ...crew, logo: logo("dark") })).toBe(LIGHT_TILE);
    expect(logoBackdrop({ ...crew, logo: logo("light") })).toBe(DARK_TILE);
    expect(logoBackdrop({ ...crew, logo: logo("opaque") })).toBeNull();
    expect(logoBackdrop({ ...crew, logo: logo("dark"), logoBackground: "dark" })).toBe(DARK_TILE);
    expect(logoBackdrop({ ...crew, logo: logo("opaque"), logoBackground: "crew" })).toBe("#FF7A59");
  });
});

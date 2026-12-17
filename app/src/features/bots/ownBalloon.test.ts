// The owner's balloon in an agent's color (spec 15.3): its words read on
// every color an agent can have, and a gray agent keeps the plain one.

import { describe, expect, test } from "vitest";
import { AVATAR_PALETTE } from "../../lib/protocol.gen";
import { balloonOf, contrast, ownBalloon } from "./ownBalloon";

/** Colors all around the wheel, pale, plain and dark, as a custom pick can be. */
const CUSTOM = Array.from({ length: 12 }, (_, i) => i * 30).flatMap((hue) =>
  [25, 50, 80].map((light) => hslHex(hue, 90, light)),
);

function hslHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

describe("the owner's balloon", () => {
  test.each([...AVATAR_PALETTE, ...CUSTOM])("its words read for an agent of %s", (color) => {
    const balloon = balloonOf(color);
    if (balloon) {
      expect(contrast(balloon.fill, balloon.ink)).toBeGreaterThanOrEqual(4.5);
      // Selected too, and the selection shows.
      expect(contrast(balloon.select, balloon.ink)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(balloon.select, balloon.fill)).toBeGreaterThan(1.15);
    }
  });

  test("takes the color of the agent: orange stays orange, not brown", () => {
    const { fill } = balloonOf("#FF7A59") ?? { fill: "#000000" };
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(fill.slice(at, at + 2), 16));
    expect(r).toBeGreaterThan(190);
    expect(g).toBeLessThan(130);
    expect(b).toBeLessThan(g as number);
  });

  test("a white, gray or black agent keeps the plain balloon", () => {
    for (const gray of ["#FFFFFF", "#8A8A8A", "#000000"]) {
      expect(balloonOf(gray)).toBeNull();
      expect(ownBalloon(gray)).toBeUndefined();
    }
    expect(ownBalloon(undefined)).toBeUndefined();
  });
});

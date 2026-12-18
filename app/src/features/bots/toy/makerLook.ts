// The Maker's toy (spec 36.3, 44.2): a white sparkle of its own, four soft
// points with a small sparkle floating above them, in velvet lit to shine,
// so it reads as the one who builds the rest and never as an agent: no
// agent is white, and none has this shape. The outline is drawn here, in
// the package's design box (100 square, centered on 50, 50); it is not
// traced from anywhere.

import type { BotAvatarDrawConfig } from "bot-avatars";
import type { Finish, Outline } from "./toyLook";

/** The Maker's color, as the daemon keeps it. */
export const MAKER_TOY_COLOR = "#ffffff";

const fixed = (value: number) => Math.round(value * 100) / 100;

/**
 * A four-pointed sparkle around (`cx`, `cy`) with soft tips: `waist` is how
 * far in its sides curve, a share of `size`.
 */
export function sparkle(cx: number, cy: number, size: number, waist: number): string {
  const count = 240;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const r = size * (waist + (1 - waist) * ((1 + Math.cos(4 * angle)) / 2) ** 2);
    return `${fixed(cx + Math.sin(angle) * r)} ${fixed(cy - Math.cos(angle) * r)}`;
  });
  return `M${points.join("L")}Z`;
}

/** The sparkle, and the small one as a part that turns with it. */
export const MAKER_OUTLINE: Outline & { key: string } = {
  key: "maker-sparkle",
  path: sparkle(48, 54, 40, 0.56),
  parts: sparkle(82, 14, 10, 0.4),
  faceX: 48,
  faceY: 56,
  faceScale: 0.78,
};

/**
 * The sparkle alone for Botloft's mark when it is small (spec 44.8): the
 * floating one would be a speck, so it goes, and the sparkle and its eyes
 * grow into the room it leaves.
 */
export const MAKER_SMALL_OUTLINE: Outline & { key: string } = {
  key: "maker-sparkle-small",
  path: sparkle(50, 50, 46, 0.6),
  faceX: 50,
  faceY: 52,
  faceScale: 1,
};

/**
 * The sparkle keeps its velvet while the agents' toys are crisp: crisp,
 * white has no light and shade and fades into a light page, and the app's
 * icon is the velvet one.
 */
export const MAKER_FINISH: Finish = "velvet";

/** The velvet lit to shine: a strong satin sheen, a bright rim from behind and glinting fibres. */
export const MAKER_LIGHT: Partial<BotAvatarDrawConfig> = {
  sheen: 0.75,
  rim: 1.5,
  backSoftness: 0.35,
  shine: 0.6,
  highlight: 1.75,
  shadow: 0.9,
};

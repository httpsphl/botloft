// Draws a player's mascot on a canvas, for the motion lab (dev only), as
// ToyAvatar.tsx does in the app, with what it holds over it.

import { BOT_AVATAR_OVERSCAN, drawBotAvatarFrame } from "bot-avatars";
import { drawHeld } from "../../features/bots/toy/motion/propArt";
import {
  DEFAULT_FINISH,
  drawConfig,
  NO_WEAR,
  outlineOf,
  type ToyShape,
  type Wear,
} from "../../features/bots/toy/toyLook";
import type { Player } from "./players";

export interface Subject {
  shape: ToyShape;
  color: string;
  size: number;
  theme: "dark" | "light";
  wear?: Wear;
}

/** The side of the canvas a toy of `size` is drawn on. */
export const spanOf = (size: number) => size * BOT_AVATAR_OVERSCAN;

export function paint(
  g: CanvasRenderingContext2D,
  player: Player,
  { shape, color, size, theme, wear = NO_WEAR }: Subject,
  dpr: number,
): void {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBotAvatarFrame(
    g,
    size,
    player.pose,
    drawConfig({ shape, color, finish: DEFAULT_FINISH, wear, mouth: false, theme }, false, dpr),
  );
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // The package's boxes are 100 square, the middle at 50.
  const eyes = outlineOf(shape).faceY - 50;
  if (player.held) drawHeld(g, size, spanOf(size), player.held, { theme, glow: color, eyes });
}

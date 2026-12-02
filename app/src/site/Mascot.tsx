// A mascot on the site (spec 39.4, 44): an agent's toy, or Botloft's own
// mark. The built page holds only its place, an empty drawing of its size
// (a whole mascot is too heavy to repeat in every page); the page's script
// puts a live one there, with the color, size, mood, shape and wear
// written on the place (main.tsx).

import type { Mood } from "../features/bots/mascotMood";
import type { BotShape, Glasses, Hat, Wear } from "../lib/protocol.gen";

export interface MascotProps {
  color: string;
  /** Its height in pixels; the mascot's drawing is as wide as it is tall. */
  size: number;
  mood: Mood;
  /** In a demo, the moods it takes on its steps: `0:awake,3:working` (player.ts). */
  moods?: string;
  className?: string;
  /** The toy's shape (spec 44.2); the flame without one. */
  shape?: BotShape;
  /** What it wears: a chief's crown, glasses, headphones (spec 44.3). */
  wear?: Wear;
  /** Botloft's own mark (spec 44.8) in place of an agent. */
  brand?: boolean;
}

/** A chief's wear: the crown and nothing else. */
export const CROWNED: Wear = { hat: "crown", glasses: "none", headphones: false };

export function Mascot({
  color,
  size,
  mood,
  moods,
  className = "",
  shape,
  wear,
  brand,
}: MascotProps) {
  return (
    <span
      className={`site-mascot ${className}`}
      data-color={color}
      data-size={size}
      data-mood={mood}
      data-moods={moods}
      data-shape={shape}
      data-wear={wear && `${wear.hat} ${wear.glasses} ${wear.headphones ? 1 : 0}`}
      data-brand={brand || undefined}
      aria-hidden
    >
      <svg width={size} height={size} viewBox="0 0 1 1" />
    </span>
  );
}

/** What a place asks for, read back from the built page. */
export function readMascot(element: HTMLElement): MascotProps | null {
  const { color, size, mood, shape, wear, brand } = element.dataset;
  const pixels = Number(size);
  if (!color || !mood || !Number.isFinite(pixels) || pixels <= 0) {
    return null;
  }
  const [hat, glasses, headphones] = wear?.split(" ") ?? [];
  return {
    color,
    size: pixels,
    mood: mood as Mood,
    ...(shape && { shape: shape as BotShape }),
    ...(hat &&
      glasses && {
        wear: { hat: hat as Hat, glasses: glasses as Glasses, headphones: headphones === "1" },
      }),
    ...(brand !== undefined && { brand: true }),
  };
}

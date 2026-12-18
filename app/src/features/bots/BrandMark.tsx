// Botloft's own mark (spec 44.8): the Maker's white sparkle in mid-jump,
// leaning back and looking up, chosen by the owner from the lab's
// candidates (dev/BrandLab.tsx). It stands for Botloft itself: the title
// bar, the messages Botloft writes, the welcome and setup screens, pages
// of every agent and the app's icon. Under 48 px it stands upright, with
// no floating sparkle and bigger eyes, as a lean and a speck read as a
// smudge that small. On a light surface it keeps the
// Maker's soft outline (toy.css). `live` lets it move, with its moods,
// where Botloft does something (the setup screen); still, it holds its
// pose, its eyes up and to the side.

import type { Mood } from "./mascotMood";
import {
  MAKER_FINISH,
  MAKER_LIGHT,
  MAKER_OUTLINE,
  MAKER_SMALL_OUTLINE,
  MAKER_TOY_COLOR,
} from "./toy/makerLook";
import { ToyAvatar } from "./toy/ToyAvatar";

/** How far the mark leans, in degrees, and where it looks (-1 to 1 across its head). */
export const BRAND_TILT = -14;
export const BRAND_EYES = { x: 0.4, y: -0.4 };
/** Under this size, the mark stands upright. */
const UPRIGHT_UNDER = 48;

export function BrandMark({
  size,
  mood = "awake",
  live = false,
  theme,
}: {
  size: number;
  mood?: Mood;
  /** Moves with its moods, in place of holding its pose. */
  live?: boolean;
  /** The surface it sits on; by default the app's theme. */
  theme?: "dark" | "light";
}) {
  const leaning = size >= UPRIGHT_UNDER;
  return (
    <span
      data-brand
      aria-hidden
      className="inline-flex shrink-0"
      style={leaning ? { transform: `rotate(${BRAND_TILT}deg)` } : undefined}
    >
      <ToyAvatar
        maker
        shape="flame"
        outline={leaning ? MAKER_OUTLINE : MAKER_SMALL_OUTLINE}
        light={MAKER_LIGHT}
        finish={MAKER_FINISH}
        color={MAKER_TOY_COLOR}
        size={size}
        mood={mood}
        still={!live}
        {...(leaning && !live ? { pose: BRAND_EYES } : {})}
        {...(theme ? { theme } : {})}
      />
    </span>
  );
}

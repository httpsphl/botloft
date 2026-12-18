// The Maker as a toy (spec 36.3, 44.2): the white sparkle of makerLook.ts,
// moving and making faces as any toy does. On a light surface a soft
// outline keeps the white from fading into the page (toy.css).

import type { Mood } from "../BotAvatar";
import type { Doing, Face } from "../mascotLook";
import { MAKER_FINISH, MAKER_LIGHT, MAKER_OUTLINE, MAKER_TOY_COLOR } from "./makerLook";
import { ToyAvatar } from "./ToyAvatar";

export function MakerToy({
  size = 28,
  mood,
  still = false,
  starting = false,
  face = null,
  doing = null,
  seed,
  theme,
}: {
  size?: number;
  mood?: Mood | undefined;
  still?: boolean;
  starting?: boolean;
  face?: Face | null;
  doing?: Doing | null;
  seed?: string | undefined;
  theme?: "dark" | "light";
}) {
  return (
    <ToyAvatar
      maker
      shape="flame"
      outline={MAKER_OUTLINE}
      light={MAKER_LIGHT}
      finish={MAKER_FINISH}
      color={MAKER_TOY_COLOR}
      size={size}
      mood={mood}
      still={still}
      starting={starting}
      face={face}
      doing={doing}
      seed={seed}
      {...(theme ? { theme } : {})}
    />
  );
}

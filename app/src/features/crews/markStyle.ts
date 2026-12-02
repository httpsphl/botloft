// What a crew's mark shows (spec 43.3): its logo on the right background,
// or its icon (43.8) or the first letter of its name in its color. Crews
// without a color get one of the palette's, the same every time, so every
// mark has one.

import {
  AVATAR_PALETTE,
  type Crew,
  type CrewLogo,
  type LogoBackground,
} from "../../lib/protocol.gen";

/** What a crew's mark needs: its logo's tone and time, not the logo's colors. */
export type MarkedCrew = Pick<Crew, "id" | "name" | "color" | "logoBackground" | "icon"> & {
  logo: Pick<CrewLogo, "tone" | "updatedAt"> | null;
};

/** The light and dark backgrounds of a logo, the same in both themes. */
export const LIGHT_TILE = "#FFFFFF";
export const DARK_TILE = "#18181B";

/** The crew's color, or one of the palette's picked by its id. */
export function crewColor(crew: Pick<Crew, "id" | "color">): string {
  if (crew.color) {
    return crew.color;
  }
  let hash = 0;
  for (const char of crew.id) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length] ?? "#7C7C86";
}

/** The first letter of the name, as one character the eye sees (an emoji too). */
export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return "?";
  }
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const first = segmenter.segment(trimmed)[Symbol.iterator]().next().value?.segment ?? trimmed;
  return first.toLocaleUpperCase();
}

/** Black or white, whichever reads better on `color` (`#RRGGBB`). */
export function inkOn(color: string): string {
  const hex = color.replace("#", "");
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.4 ? "#111114" : "#FFFFFF";
}

/**
 * The background the logo shows on: the owner's choice, else what its tone
 * asks for. `null` lets a picture with a background of its own fill the
 * square.
 */
export function logoBackdrop(
  crew: Pick<MarkedCrew, "id" | "color" | "logo" | "logoBackground">,
): string | null {
  const chosen: LogoBackground | null = crew.logoBackground;
  if (chosen === "light") {
    return LIGHT_TILE;
  }
  if (chosen === "dark") {
    return DARK_TILE;
  }
  if (chosen === "crew") {
    return crewColor(crew);
  }
  switch (crew.logo?.tone) {
    case "dark":
      return LIGHT_TILE;
    case "light":
      return DARK_TILE;
    default:
      return null;
  }
}

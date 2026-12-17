// The owner's balloon in an agent's chat, in that agent's color (spec 15.3):
// with the mascots, the color of a screen of neutral grays. A warm color
// made dark turns brown, so how light the fill is follows its hue, and the
// words on it are white or near black, whichever reads better, always at
// 4.5:1 or more. A white or gray agent has no color to lend: its chat keeps
// the balloon of tokens.css.

import type { CSSProperties } from "react";

type Triple = [number, number, number];

const WHITE = "#ffffff";
const BLACK = "#181818";
/** Less color than this is a gray. */
const GRAY_UNDER = 0.03;
/** The most color the fill takes, so a neon pick does not glare. */
const MOST_COLOR = 0.17;
/** What words need over what they sit on (WCAG AA). */
const READS = 4.5;

/** How light a clean fill of each hue is (OKLCH): yellow far lighter than violet. */
const LIGHT: [hue: number, light: number][] = [
  [0, 0.6],
  [25, 0.6],
  [45, 0.68],
  [75, 0.78],
  [100, 0.83],
  [130, 0.76],
  [155, 0.7],
  [195, 0.7],
  [235, 0.62],
  [265, 0.56],
  [300, 0.56],
  [345, 0.62],
  [360, 0.6],
];

function lightOf(hue: number): number {
  const at = Math.max(
    1,
    LIGHT.findIndex(([each]) => each >= hue),
  );
  const [h1, l1] = LIGHT[at - 1] as [number, number];
  const [h2, l2] = LIGHT[at] as [number, number];
  return l1 + ((l2 - l1) * (hue - h1)) / (h2 - h1);
}

function linearOf(hex: string): Triple {
  return [1, 3, 5].map((at) => {
    const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Triple;
}

/** The color's share of color and its hue, in OKLCH. */
function chromaAndHue(hex: string): [chroma: number, hue: number] {
  const [r, g, b] = linearOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

/** OKLCH to a color the screen has, cut at the edges of sRGB. */
function toHex(light: number, chroma: number, hue: number): string {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear: Triple = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const channel = (value: number) => {
    const v = Math.min(1, Math.max(0, value));
    const out = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(out * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${linear.map(channel).join("")}`;
}

/** `hex` with `share` of black (0) or white (255) in it. */
function toward(hex: string, end: 0 | 255, share: number): string {
  const channel = (at: number) => {
    const v = Number.parseInt(hex.slice(at, at + 2), 16);
    return Math.round(v + (end - v) * share)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** How much two colors stand apart (WCAG). */
export function contrast(one: string, other: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = linearOf(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

interface Balloon {
  fill: string;
  ink: string;
  /** Behind words the owner selects: the fill a step away from the ink. */
  select: string;
}

/** The balloon's fill and its words for an agent of `color`; `null` for a white or gray one. */
export function balloonOf(color: string): Balloon | null {
  const [chroma, hue] = chromaAndHue(color);
  if (chroma < GRAY_UNDER) {
    return null;
  }
  const light = lightOf(hue);
  const most = Math.min(chroma, MOST_COLOR);
  // White on a strong color looks best, so a step darker is worth it.
  for (const darker of [0, 0.03, 0.06]) {
    const fill = toHex(light - darker, most, hue);
    if (contrast(fill, WHITE) >= READS) {
      return { fill, ink: WHITE, select: toward(fill, 0, 0.35) };
    }
  }
  const fill = toHex(light, most, hue);
  return { fill, ink: BLACK, select: toward(fill, 255, 0.5) };
}

/** The tokens that give a chat the balloon of its agent's color. */
export function ownBalloon(color: string | undefined): CSSProperties | undefined {
  const balloon = color ? balloonOf(color) : null;
  if (!balloon) {
    return undefined;
  }
  // A link in it is told by its line: no blue reads on every color.
  return {
    "--bubble-own": balloon.fill,
    "--bubble-own-ink": balloon.ink,
    "--bubble-own-link": balloon.ink,
    "--bubble-own-select": balloon.select,
  } as CSSProperties;
}

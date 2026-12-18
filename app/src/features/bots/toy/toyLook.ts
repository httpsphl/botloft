// What the toy mascot (ToyAvatar.tsx) looks like: its shape, its color,
// its finish and what it wears, as the draw settings of `bot-avatars`
// (MIT, Jakub Antalik, libraries.dev/bots), whose renderer draws it. The
// shapes are a few of the package's, chosen to read at the sidebar's 28
// px, and the Botloft flame, from our own artwork (mascotArt.ts).

import {
  autoInk,
  type BotAvatarDrawConfig,
  type BotAvatarShading,
  type BotAvatarState,
  type BotAvatarType,
  botAvatarPresets,
  botAvatarShapes,
} from "bot-avatars";
import { BOT_SHAPES, NO_WEAR } from "../../../lib/mascot";
import type { BotShape, Wear } from "../../../lib/protocol.gen";
import type { Mood } from "../BotAvatar";
import { EYES, OUTLINE } from "../mascotArt";
import { toHex, toHsl } from "../retint";
import { boxOf, type Point, piecesOf, polygons } from "./outline";

/** The shapes, as the daemon knows them (spec 44.2). */
export const TOY_SHAPES = BOT_SHAPES;

export type ToyShape = BotShape;

/**
 * What the toy is made of. Three plush furs on the package's `fabric`:
 * its own pile, a short velvet with a satin sheen, and a long shaggy one;
 * then its four smooth finishes: soft light (`smooth`), a lit rim with a
 * clean edge (`crisp`), no light at all (`flat`) and glossy `plastic`.
 */
export const FINISHES = [
  "fabric",
  "velvet",
  "shaggy",
  "smooth",
  "crisp",
  "flat",
  "plastic",
] as const;

export type Finish = (typeof FINISHES)[number];

/**
 * The finish a toy has unless it is given another: full color with a clean
 * edge, as on the app's neutral grays the mascot is the color of the screen.
 */
export const DEFAULT_FINISH: Finish = "crisp";

/** The package's shading each finish is drawn with. */
function shadingOf(finish: Finish): BotAvatarShading {
  return finish === "velvet" || finish === "shaggy" ? "fabric" : finish;
}

export type { Wear };
export { NO_WEAR };

/** The renderer's three states for our moods: busy works, idle sleeps, the rest stand awake. */
export function toyState(mood: Mood | undefined): BotAvatarState {
  if (mood === "working") return "working";
  if (mood === "idle" || mood === "sleeping") return "sleeping";
  return "default";
}

/**
 * The body color for an agent's `color`: a little more saturated, as the
 * package paints by default (more there, but our colors start brighter),
 * so its light and shade keep the color. White (the Maker) stays white.
 */
export function toyColor(color: string): string {
  const [h, s, l] = toHsl(color);
  if (s === 0) return color;
  return toHex(h, Math.min(1, s + 0.1), l);
}

/** A toy's outline in the package's design box, and where its face sits. */
export interface Outline {
  path: string;
  parts?: string;
  faceX: number;
  faceY: number;
  faceScale: number;
}

/** `shapes` as a path in the package's design box: 100 square, centered on (50, 50). */
function intoBox(shapes: Point[][], around: Point[][], fill = 84) {
  const box = boxOf(around);
  const k = fill / Math.max(box.w, box.h);
  const at = ({ x, y }: Point) => ({
    x: 50 + (x - box.x - box.w / 2) * k,
    y: 50 + (y - box.y - box.h / 2) * k,
  });
  const fixed = (value: number) => Math.round(value * 100) / 100;
  const path = shapes
    .map(
      (shape) =>
        `M${shape
          .map(at)
          .map(({ x, y }) => `${fixed(x)} ${fixed(y)}`)
          .join("L")}Z`,
    )
    .join("");
  return { path, at };
}

/** The flame: its body as the outline, its loose drop as a thin part behind it. */
function flame(): Outline {
  const [body = "", drop = ""] = piecesOf(OUTLINE);
  const bodyShapes = polygons(body, 3);
  const dropShapes = polygons(drop, 3);
  const all = [...bodyShapes, ...dropShapes];
  const { path, at } = intoBox(bodyShapes, all);
  const [left, right] = EYES.map(({ x, y }) => at({ x, y })) as [Point, Point];
  return {
    path,
    parts: intoBox(dropShapes, all).path,
    faceX: (left.x + right.x) / 2,
    faceY: (left.y + right.y) / 2,
    faceScale: 0.95,
  };
}

const outlines = new Map<ToyShape, Outline>();

/** The outline of `shape` and where its face sits. */
export function outlineOf(shape: ToyShape): Outline {
  let outline = outlines.get(shape);
  if (!outline) {
    if (shape === "flame") {
      outline = flame();
    } else {
      const preset = botAvatarPresets[shape as BotAvatarType];
      outline = {
        path: botAvatarShapes[shape as BotAvatarType],
        faceX: preset.faceX,
        faceY: preset.faceY,
        faceScale: preset.faceScale,
      };
    }
    outlines.set(shape, outline);
  }
  return outline;
}

/** The light of the plush finishes, as the package sets it for its fur. */
const PLUSH: Partial<BotAvatarDrawConfig> = {
  shadow: 1.15,
  highlight: 1.45,
  light: 295,
  rim: 0.6,
  spread: 1.6,
  lightFront: 32,
  shine: 0,
  sheen: 0,
  backSoftness: 1,
};

/** The light of the smooth finishes, as the package sets it by default. */
const SMOOTH: Partial<BotAvatarDrawConfig> = {
  shadow: 0.35,
  highlight: 1.3,
  light: 300,
  rim: 0.5,
  spread: 1.55,
};

/** Each finish's light and, for the plush ones, its pile. */
const LIGHT: Record<Finish, Partial<BotAvatarDrawConfig>> = {
  fabric: {
    ...PLUSH,
    fur: { length: 1, density: 1.6, fuzz: 0.9, clumps: 0.4, curl: 0.7, gravity: 0.9 },
  },
  velvet: {
    ...PLUSH,
    sheen: 0.35,
    fur: { length: 0.4, density: 2, fuzz: 0.3, clumps: 0.1, curl: 0.2, gravity: 0.4 },
  },
  shaggy: {
    ...PLUSH,
    fur: { length: 2, density: 1.4, fuzz: 1, clumps: 0.75, curl: 0.8, gravity: 0.95 },
  },
  smooth: SMOOTH,
  crisp: SMOOTH,
  flat: SMOOTH,
  plastic: SMOOTH,
};

const paths = new Map<string, Path2D>();

function path2d(d: string): Path2D {
  let path = paths.get(d);
  if (!path) {
    path = new Path2D(d);
    paths.set(d, path);
  }
  return path;
}

export interface Look {
  /** An outline of its own, in place of the shape's, with a name for the material caches. */
  outline?: (Outline & { key: string }) | undefined;
  /** Light of its own over its finish's (the Maker's), with the outline's key naming it. */
  light?: Partial<BotAvatarDrawConfig> | undefined;
  shape: ToyShape;
  color: string;
  finish: Finish;
  wear: Wear;
  /** A small mouth under the eyes, as the package can draw. */
  mouth: boolean;
  theme: "dark" | "light";
}

/** The renderer's settings for `look`. `still`: no motion follows, so it bakes its material now. */
export function drawConfig(look: Look, still: boolean, dpr: number): BotAvatarDrawConfig {
  const outline = look.outline ?? outlineOf(look.shape);
  const color = toyColor(look.color);
  return {
    ...LIGHT[look.finish],
    ...look.light,
    path: path2d(outline.path),
    ...(outline.parts ? { parts: path2d(outline.parts), partsDepth: 0.5 } : {}),
    face: look.mouth ? "mouth" : "eyes",
    faceX: outline.faceX,
    faceY: outline.faceY,
    faceScale: outline.faceScale,
    color,
    ink: autoInk(color),
    shading: shadingOf(look.finish),
    depth: 0.65,
    roundness: 1,
    vivid: 0,
    typeKey: `botloft-${look.outline?.key ?? look.shape}-${look.finish}`,
    still,
    theme: look.theme,
    dpr,
    wear: {
      ...look.wear,
      bowTie: false,
      color: "#2b2b2b",
      fabric: shadingOf(look.finish) === "fabric",
    },
  };
}

// The mascot as a soft toy in 3D (spec 44): one of a few shapes, the
// Botloft flame among them, in full color with a clean edge (the Maker's
// sparkle in velvet), maybe with a hat, glasses or headphones. `bot-avatars`
// (MIT, Jakub Antalik) draws it from a pose; the pose is our own rig's
// (motion/rig.ts), which plays what its mood asks (toyMoves.ts), and what
// it holds at work is drawn over it (motion/propArt.ts). toyClock.ts
// decides when it moves, so only a working mascot moves on and on and the
// rest hold still at no cost between moments. A worried or sleepy face is
// the pose adjusted before each draw (toyFace.ts).

import { BOT_AVATAR_OVERSCAN, drawBotAvatarFrame } from "bot-avatars";
import { useLayoutEffect, useRef, useState } from "react";
import type { Doing, Face } from "../mascotLook";
import type { Mood } from "../mascotMood";
import { drawHeld } from "./motion/propArt";
import { ToyRig } from "./motion/rig";
import { finishLater, forgetFinish } from "./toyBake";
import { join, type Toy } from "./toyClock";
import { withFace } from "./toyFace";
import {
  DEFAULT_FINISH,
  drawConfig,
  type Finish,
  type Look,
  NO_WEAR,
  outlineOf,
  type ToyShape,
  type Wear,
} from "./toyLook";
import { fidgetsOf, homeOf, workOf } from "./toyMoves";
import { followMouse } from "./toyPointer";
import { ahead } from "./toyPose";
import { useToyMoves } from "./useToyMoves";
import "./toy.css";

/** Under this size, what it holds would be a smudge. */
const HOLDS_FROM = 20;

/** A number from 0 to 1 that stays the same for the same mascot. */
function seedOf(key: string): number {
  let hash = 7;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  return hash / 100003;
}

function themeOf(element: Element | null): "dark" | "light" {
  const marked = element?.closest("[data-theme]")?.getAttribute("data-theme");
  return marked === "light" ? "light" : "dark";
}

export function ToyAvatar({
  color,
  size = 28,
  mood,
  doing = null,
  still = false,
  starting = false,
  shape = "flame",
  finish = DEFAULT_FINISH,
  wear = NO_WEAR,
  face = null,
  mouth = false,
  outline,
  light,
  glow,
  maker = false,
  gaze = null,
  pose,
  seed,
  theme,
}: {
  color: string;
  size?: number;
  mood?: Mood | undefined;
  /** What its bot is doing as it works, which its body shows. */
  doing?: Doing | null;
  /** Shows the mood without moving. */
  still?: boolean;
  /** Its bot is starting up: done, it does not cheer as for finished work. */
  starting?: boolean;
  shape?: ToyShape;
  finish?: Finish;
  wear?: Wear;
  /** The face on top of its mood (mascotLook.ts). */
  face?: Face | null;
  /** A small mouth under the eyes. */
  mouth?: boolean;
  /** An outline of its own in place of the shape's (the Maker's). */
  outline?: Look["outline"];
  /** Light of its own over its finish's. */
  light?: Look["light"];
  /** A soft halo of this color behind it, standing still. */
  glow?: string | undefined;
  /** The Maker's toy: outlined on a light surface (toy.css). */
  maker?: boolean;
  /** Where it glances for a moment, toward another mascot (useGlance.ts): -1 to 1 across its head. */
  gaze?: { x: number; y: number } | null;
  /** Held looking there, for a still toy in a picture such as Botloft's mark (toyPose.ts). */
  pose?: { x: number; y: number } | undefined;
  /** Whose mascot it is: each moves in its own way, always the same. */
  seed?: string | undefined;
  /** The surface it sits on; by default the app's theme. */
  theme?: "dark" | "light";
}) {
  const root = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [rig] = useState(() => {
    const own = new ToyRig(seedOf(seed ?? `${shape}${color}`), homeOf(mood));
    const work = workOf(mood, doing);
    own.keep(work);
    if (pose) own.setPointer(pose.x, pose.y, 1);
    // Those that work are each at another point of it as a page opens.
    if (work || pose) ahead(own, work && !still ? own.random() * 1.5 : 0);
    return own;
  });
  const look = useRef<(Omit<Look, "theme"> & { theme: Look["theme"] | null }) | null>(null);
  const toy = useRef<Toy | null>(null);
  // Read by the clock and the mouse's listener, which outlive a render.
  const now = useRef({ still, mood, face });
  now.current = { still, mood, face };

  // What it looks like, read by every draw, the clock's included.
  look.current = {
    shape,
    color,
    finish,
    wear,
    mouth,
    outline,
    light,
    theme: theme ?? null,
  };

  useLayoutEffect(() => {
    const target = canvas.current;
    const holder = root.current;
    if (!target || !holder || typeof Path2D === "undefined") return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const span = size * BOT_AVATAR_OVERSCAN;
    const px = Math.round(span * dpr);
    target.width = px;
    target.height = px;
    const g = target.getContext("2d");
    if (!g) return;
    const draw = (stillNow: boolean) => {
      if (!look.current) return;
      const surface = look.current.theme ?? themeOf(holder);
      const shown = withFace(rig.pose, now.current.face, performance.now());
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const config = drawConfig({ ...look.current, theme: surface }, stillNow, dpr);
      drawBotAvatarFrame(g, size, shown, config);
      if (!rig.held.prop || size < HOLDS_FROM) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The package's boxes are 100 square, the middle at 50.
      const eyes = (look.current.outline ?? outlineOf(look.current.shape)).faceY - 50;
      drawHeld(g, size, span, rig.held, { theme: surface, glow: look.current.color, eyes });
    };
    const fidgets = fidgetsOf(rig.random);
    const mine: Toy = {
      rig,
      draw,
      root: holder,
      held: () => now.current.still,
      settle: () => ahead(rig),
      fidget: {
        everyMs: () => fidgets.everyMs(now.current.mood),
        // A small move of its own gives way to work that starts meanwhile.
        play: () => rig.play(fidgets.next(now.current.mood), true),
      },
    };
    toy.current = mine;
    // At once with the stand-in of a moving toy, then with its plush when the
    // browser is idle (toyBake.ts), so a page of new toys never freezes.
    draw(false);
    finishLater(mine);
    const leave = join(mine, false);
    const unfollow = followMouse(mine, () => now.current.still);
    return () => {
      toy.current = null;
      forgetFinish(mine);
      unfollow();
      leave();
    };
  }, [rig, size]);

  // A new look is drawn at once; a moving mascot picks it up on its next step.
  const lookKey = [
    shape,
    outline?.key,
    color,
    finish,
    wear.hat,
    wear.glasses,
    wear.headphones,
    mouth,
    face,
    theme,
  ].join();
  const drawnKey = useRef(lookKey);
  useLayoutEffect(() => {
    if (drawnKey.current === lookKey) return;
    drawnKey.current = lookKey;
    const mine = toy.current;
    if (!mine) return;
    mine.draw(false);
    finishLater(mine);
  }, [lookKey]);

  const { poke } = useToyMoves(toy, rig, { mood, doing, starting, still, face, gaze });

  const pad = (size * (BOT_AVATAR_OVERSCAN - 1)) / 2;
  return (
    <span
      ref={root}
      aria-hidden
      onClick={poke}
      className="toy"
      data-mood={mood}
      data-shape={shape}
      data-face={face ?? undefined}
      data-maker={maker || undefined}
      style={{
        position: "relative",
        display: "inline-block",
        flexShrink: 0,
        width: size,
        height: size,
      }}
    >
      {glow && (
        <span
          className="toy-glow"
          style={{
            position: "absolute",
            inset: -size * 0.3,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${glow} 0%, transparent 62%)`,
            pointerEvents: "none",
          }}
        />
      )}
      <canvas
        ref={canvas}
        style={{
          position: "absolute",
          left: -pad,
          top: -pad,
          width: size * BOT_AVATAR_OVERSCAN,
          height: size * BOT_AVATAR_OVERSCAN,
          pointerEvents: "none",
        }}
      />
    </span>
  );
}

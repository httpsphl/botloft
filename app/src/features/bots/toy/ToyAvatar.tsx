// The mascot as a soft toy in 3D (a prototype in `?lab`): one of a few
// shapes, the Botloft flame among them, in full color with a clean edge
// (the Maker's sparkle in velvet), maybe with a hat, glasses or headphones. `bot-avatars` (MIT, Jakub
// Antalik) draws it and moves its rig; toyClock.ts decides when it moves,
// so only a working mascot moves on and on and the rest hold still at no
// cost between moments. The moods map onto its three states (toyLook.ts);
// the moments of mascotMoments.ts play on its rig: a cheer is a hop with
// a full turn, a wake or a change of mood eases from one pose to the next.
// Its face (focused, worried, sleepy, surprised as it wakes) is the rig's
// pose adjusted before each draw (toyFace.ts).

import { BOT_AVATAR_OVERSCAN, BotAvatarSim, drawBotAvatarFrame } from "bot-avatars";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Mood } from "../BotAvatar";
import { lessMotion } from "../eyeMoments";
import type { Face } from "../mascotLook";
import { MOMENT_MS, useMoment } from "../mascotMoments";
import { GLANCE_MS } from "../useGlance";
import { finishLater, forgetFinish } from "./toyBake";
import { join, keepMoving, liven, type Toy } from "./toyClock";
import { type ToyFace, withFace } from "./toyFace";
import {
  DEFAULT_FINISH,
  drawConfig,
  type Finish,
  type Look,
  NO_WEAR,
  type ToyShape,
  toyState,
  type Wear,
} from "./toyLook";
import { followMouse } from "./toyPointer";
import { posed } from "./toyPose";
import "./toy.css";

/** How long a change of mood takes to ease into the new pose. */
const SETTLE_MS = 1400;
/** How long it looks surprised as it wakes, and worried after a failure. */
const SURPRISE_MS = 700;
const WORRY_MS = 5000;
/** How long a hop and turn on a click takes. */
const POKE_MS = 1300;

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
  theme,
}: {
  color: string;
  size?: number;
  mood?: Mood | undefined;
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
  /** The surface it sits on; by default the app's theme. */
  theme?: "dark" | "light";
}) {
  const root = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = toyState(mood);
  const [sim] = useState(() => {
    const rig = new BotAvatarSim(seedOf(`${shape}${color}`), state);
    rig.update(0);
    if (pose) posed(rig, pose.x, pose.y);
    return rig;
  });
  const moment = useMoment(mood, starting);
  const look = useRef<(Omit<Look, "theme"> & { theme: Look["theme"] | null }) | null>(null);
  const toy = useRef<Toy | null>(null);
  const working = state === "working" && !still;
  // Read by the mouse's listener, which outlives a render.
  const holdStill = useRef(still);
  holdStill.current = still;
  const surprisedUntil = useRef(0);
  const expression = useRef<{ face: ToyFace | null; tired: boolean }>({ face, tired: false });
  expression.current = { face, tired: mood === "tired" };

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
    const px = Math.round(size * BOT_AVATAR_OVERSCAN * dpr);
    target.width = px;
    target.height = px;
    const g = target.getContext("2d");
    if (!g) return;
    const draw = (stillNow: boolean) => {
      if (!look.current) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const surface = look.current.theme ?? themeOf(holder);
      const now = performance.now();
      const { face: made, tired } = expression.current;
      const shown = now < surprisedUntil.current ? "surprised" : made;
      drawBotAvatarFrame(
        g,
        size,
        withFace(sim.pose, shown, tired, now),
        drawConfig({ ...look.current, theme: surface }, stillNow, dpr),
      );
    };
    const mine: Toy = { sim, draw, root: holder, held: () => holdStill.current };
    toy.current = mine;
    // At once with the stand-in of a moving toy, then with its plush when the
    // browser is idle (toyBake.ts), so a page of new toys never freezes.
    draw(false);
    finishLater(mine);
    const leave = join(mine, false);
    const unfollow = followMouse(mine, () => holdStill.current);
    return () => {
      toy.current = null;
      forgetFinish(mine);
      unfollow();
      leave();
    };
  }, [sim, size]);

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
    mood === "tired",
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

  useEffect(() => {
    const mine = toy.current;
    if (!mine) return;
    keepMoving(mine, working);
  }, [working]);

  useEffect(() => {
    if (sim.state === state) return;
    sim.setState(state, still || lessMotion());
    const mine = toy.current;
    if (!mine) return;
    if (still || lessMotion()) finishLater(mine);
    else liven(mine, SETTLE_MS);
  }, [sim, state, still]);

  useEffect(() => {
    const mine = toy.current;
    if (!mine || !moment || still) return;
    if (moment === "cheer") sim.poke();
    if (moment === "wake") surprisedUntil.current = performance.now() + SURPRISE_MS;
    liven(mine, MOMENT_MS[moment] + 400);
  }, [sim, moment, still]);

  // A glance: head and eyes toward the other mascot while it lasts. The
  // moment comes first, since a new one lets go of the pointer.
  const gazeX = gaze?.x ?? null;
  const gazeY = gaze?.y ?? null;
  useEffect(() => {
    const mine = toy.current;
    if (!mine || still) return;
    if (gazeX !== null && gazeY !== null) {
      liven(mine, GLANCE_MS);
      sim.setPointer(gazeX, gazeY, 1);
    } else {
      sim.setPointer(0, 0, 0);
    }
  }, [sim, gazeX, gazeY, still]);

  /** A click makes it hop and turn right round, whatever it is doing. */
  const poke = () => {
    const mine = toy.current;
    if (!mine || still || lessMotion()) return;
    liven(mine, POKE_MS);
    sim.poke();
  };

  // A worried look darts its eyes from side to side for as long as it lasts.
  useEffect(() => {
    const mine = toy.current;
    if (!mine || face !== "worried" || still) return;
    liven(mine, WORRY_MS);
  }, [face, still]);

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

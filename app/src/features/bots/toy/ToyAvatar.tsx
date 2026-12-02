// The mascot as a soft toy in 3D (a prototype in `?lab`): one of a few
// shapes, the Botloft flame among them, in plush fur or glossy plastic,
// maybe with a hat, glasses or headphones. `bot-avatars` (MIT, Jakub
// Antalik) draws it and moves its rig; toyClock.ts decides when it moves,
// so only a working mascot moves on and on and the rest hold still at no
// cost between moments. The moods map onto its three states (toyLook.ts);
// the moments of mascotMoments.ts play on its rig: a cheer is a hop with
// a full turn, a wake or a change of mood eases from one pose to the next.

import {
  BOT_AVATAR_OVERSCAN,
  type BotAvatarFace,
  BotAvatarSim,
  drawBotAvatarFrame,
} from "bot-avatars";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Mood } from "../BotAvatar";
import { lessMotion } from "../eyeMoments";
import { MOMENT_MS, useMoment } from "../mascotMoments";
import { join, keepMoving, liven, type Toy } from "./toyClock";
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

/** How long a change of mood takes to ease into the new pose. */
const SETTLE_MS = 1400;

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
  face = "eyes",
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
  face?: BotAvatarFace;
  /** The surface it sits on; by default the app's theme. */
  theme?: "dark" | "light";
}) {
  const root = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = toyState(mood);
  const [sim] = useState(() => {
    const rig = new BotAvatarSim(seedOf(`${shape}${color}`), state);
    rig.update(0);
    return rig;
  });
  const moment = useMoment(mood, starting);
  const look = useRef<(Omit<Look, "theme"> & { theme: Look["theme"] | null }) | null>(null);
  const toy = useRef<Toy | null>(null);
  const working = state === "working" && !still;

  // What it looks like, read by every draw, the clock's included.
  look.current = {
    shape,
    color,
    finish,
    wear,
    face,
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
      drawBotAvatarFrame(
        g,
        size,
        sim.pose,
        drawConfig({ ...look.current, theme: surface }, stillNow, dpr),
      );
    };
    const mine: Toy = { sim, draw, root: holder };
    toy.current = mine;
    draw(true);
    const leave = join(mine, false);
    return () => {
      toy.current = null;
      leave();
    };
  }, [sim, size]);

  // A new look is drawn at once; a moving mascot picks it up on its next step.
  const lookKey = [
    shape,
    color,
    finish,
    wear.hat,
    wear.glasses,
    wear.headphones,
    face,
    theme,
  ].join();
  const drawnKey = useRef(lookKey);
  useLayoutEffect(() => {
    if (drawnKey.current === lookKey) return;
    drawnKey.current = lookKey;
    toy.current?.draw(true);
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
    if (still || lessMotion()) mine.draw(true);
    else liven(mine, SETTLE_MS);
  }, [sim, state, still]);

  useEffect(() => {
    const mine = toy.current;
    if (!mine || !moment || still) return;
    if (moment === "cheer") sim.poke();
    liven(mine, MOMENT_MS[moment] + 400);
  }, [sim, moment, still]);

  const pad = (size * (BOT_AVATAR_OVERSCAN - 1)) / 2;
  return (
    <span
      ref={root}
      aria-hidden
      data-mood={mood}
      data-shape={shape}
      style={{
        position: "relative",
        display: "inline-block",
        flexShrink: 0,
        width: size,
        height: size,
      }}
    >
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

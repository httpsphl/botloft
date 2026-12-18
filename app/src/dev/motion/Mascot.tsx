// One mascot of the motion lab (`?lab&motion`, dev only): a player
// (players.ts) on a canvas. One timer steps every mascot of the page, 30
// times a second as in the app, and those out of view stand still.

import { useEffect, useRef, useState } from "react";
import type { Doing } from "../../features/bots/mascotLook";
import type { ToyShape, Wear } from "../../features/bots/toy/toyLook";
import { paint, spanOf } from "./paint";
import { type Player, player, type Scene, type Style } from "./players";

interface Running {
  one: Player;
  draw(): void;
  canvas: HTMLCanvasElement;
}

const running = new Set<Running>();
let timer: ReturnType<typeof setInterval> | undefined;
let last = 0;

function inView(canvas: HTMLCanvasElement): boolean {
  const box = canvas.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
}

function tick(): void {
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  for (const { one, draw, canvas } of running) {
    if (!inView(canvas)) continue;
    one.update(dt);
    draw();
  }
}

function run(mine: Running): () => void {
  running.add(mine);
  if (timer === undefined) {
    last = performance.now();
    timer = setInterval(tick, 1000 / 30);
  }
  return () => {
    running.delete(mine);
    if (running.size > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
}

export interface MascotProps {
  style: Style;
  scene: Scene;
  doing: Doing;
  shape: ToyShape;
  color: string;
  size: number;
  seed: number;
  theme: "dark" | "light";
  wear?: Wear;
  /** Each new number plays the scene again. */
  round?: number;
}

export function Mascot({
  style,
  scene,
  doing,
  shape,
  color,
  size,
  seed,
  theme,
  wear,
  round = 0,
}: MascotProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [one] = useState(() => player(style, seed));
  const span = spanOf(size);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks for the same scene again.
  useEffect(() => one.show(scene, doing), [one, scene, doing, round]);
  useEffect(() => {
    const target = canvas.current;
    const g = target?.getContext("2d");
    if (!target || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    target.width = Math.round(span * dpr);
    target.height = Math.round(span * dpr);
    const subject = { shape, color, size, theme, ...(wear ? { wear } : {}) };
    return run({ one, canvas: target, draw: () => paint(g, one, subject, dpr) });
  }, [one, span, shape, color, size, theme, wear]);
  return (
    <canvas
      ref={canvas}
      aria-hidden
      style={{ width: span, height: span, margin: -(span - size) / 2, flexShrink: 0 }}
    />
  );
}

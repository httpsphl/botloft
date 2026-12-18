// Contact sheets of the mascots' motion (dev only): `window.motionSheet()`
// on `?lab&motion` steps a mascot at the app's 30 frames a second with no
// clock, and returns a picture: some frames in a row with their times, and
// under them how high it is, how it leans, turns and squashes over time.

import type { Doing } from "../../features/bots/mascotLook";
import type { ToyShape, Wear } from "../../features/bots/toy/toyLook";
import { paint, spanOf } from "./paint";
import { player, type Scene, type Style } from "./players";

export interface SheetOptions {
  style: Style;
  scene?: Scene;
  doing?: Doing | null;
  shape?: ToyShape;
  color?: string;
  size?: number;
  theme?: "dark" | "light";
  wear?: Wear;
  /** Where it starts, in seconds, after the scene began. */
  from?: number;
  seconds?: number;
  /** Pictures a second in the sheet. */
  fps?: number;
  columns?: number;
  seed?: number;
  /** What happens later, `at` seconds after the scene began: a change of task or mood. */
  then?: { at: number; scene: Scene; doing?: Doing | null }[];
}

const STEP = 1 / 30;
const LINES = [
  { name: "y (up)", color: "#5ec8ff", of: (p: Frame) => -p.y, range: 40 },
  { name: "lean", color: "#ffcf3f", of: (p: Frame) => p.roll, range: 30 },
  { name: "turn", color: "#4ade5c", of: (p: Frame) => p.yaw, range: 60 },
  { name: "height", color: "#ff5fa8", of: (p: Frame) => (p.sy - 1) * 100, range: 30 },
  { name: "eyes x", color: "#c9c9c9", of: (p: Frame) => p.lookX, range: 6 },
  { name: "eyes y", color: "#8b8bff", of: (p: Frame) => p.lookY, range: 7 },
] as const;

interface Frame {
  y: number;
  roll: number;
  yaw: number;
  sy: number;
  lookX: number;
  lookY: number;
}

const DEG = 180 / Math.PI;

export function motionSheet({
  style,
  scene = "working",
  doing = "write",
  shape = "ghost",
  color = "#5ec8ff",
  size = 96,
  theme = "dark",
  from = 0,
  seconds = 4,
  fps = 6,
  columns = 12,
  seed = 0.37,
  then = [],
  wear,
}: SheetOptions): string {
  const one = player(style, seed);
  for (let t = 0; t < 0.5; t += STEP) one.update(STEP);
  one.show(scene, doing);
  const later = [...then].sort((a, b) => a.at - b.at);
  let clock = 0;
  const advance = () => {
    one.update(STEP);
    clock += STEP;
    while (later[0] && clock >= later[0].at) {
      const next = later.shift();
      if (next) one.show(next.scene, next.doing ?? doing);
    }
  };
  while (clock < from - 1e-6) advance();
  const every = Math.max(1, Math.round(30 / fps));
  const steps = Math.round(seconds * 30);
  const pictures = Math.ceil(steps / every);
  const span = Math.ceil(spanOf(size));
  const rows = Math.ceil(pictures / columns);
  const label = 14;
  const graph = 210;
  const canvas = document.createElement("canvas");
  canvas.width = columns * span;
  canvas.height = rows * (span + label) + graph;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = theme === "dark" ? "#191919" : "#f4f4f5";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = "11px monospace";
  const cell = document.createElement("canvas");
  cell.width = span;
  cell.height = span;
  const pen = cell.getContext("2d") as CanvasRenderingContext2D;
  const frames: Frame[] = [];
  for (let step = 0; step < steps; step++) {
    if (step % every === 0) {
      const index = step / every;
      const x = (index % columns) * span;
      const y = Math.floor(index / columns) * (span + label);
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, span, span);
      paint(pen, one, { shape, color, size, theme, ...(wear ? { wear } : {}) }, 1);
      g.drawImage(cell, x, y);
      g.fillStyle = "#8a8a8a";
      g.fillText(`${(from + step / 30).toFixed(2)}s`, x + 6, y + span + 10);
    }
    const { pose } = one;
    const turn = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
    frames.push({
      y: pose.y,
      roll: pose.roll * DEG,
      yaw: turn * DEG,
      sy: pose.sy,
      lookX: pose.lookX,
      lookY: pose.lookY,
    });
    advance();
  }
  const top = rows * (span + label);
  const band = graph / 2;
  LINES.forEach((line, index) => {
    const lower = index >= 3;
    const middle = top + (lower ? band * 1.5 : band * 0.5);
    g.strokeStyle = line.color;
    g.lineWidth = 1.5;
    g.beginPath();
    frames.forEach((frame, at) => {
      const x = (at / Math.max(1, frames.length - 1)) * canvas.width;
      const y = middle - (line.of(frame) / line.range) * (band * 0.45);
      if (at === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
    g.fillStyle = line.color;
    g.fillText(`${line.name} ±${line.range}`, 8 + (index % 3) * 120, top + (lower ? band : 0) + 14);
  });
  return canvas.toDataURL("image/png");
}

declare global {
  interface Window {
    motionSheet?: (options: SheetOptions) => string;
  }
}

/** Offers `window.motionSheet` to the script that reads the sheets back. */
export function offerSheets(): void {
  window.motionSheet = motionSheet;
}

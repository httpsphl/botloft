// The laptop a mascot works at, seen from behind (propArt.ts draws it): the
// back of its lid, the hinge under it and the screen's light spilling up on
// the mascot's face. It stands a little in front of the mascot, so its foot
// is under the mascot's, and it is as low as the face asks: shapes with a
// low face get a shorter lid, and under the lowest faces it stands a little
// further in front, so both eyes always show over it.

import { clamp, mix } from "../spring";
import { type Draw, GROUND } from "./prop";

/** Its foot: in front of the mascot, so a little lower on the screen. */
const FOOT = GROUND + 6;
const HINGE = 3.4;
/** Room between the middle of the eyes and the top of the lid, for the eyes, a nod and a look down. */
const CLEAR = 21;
/** The lowest a lid's top goes where it stands, and how much further in front a low face moves it. */
const LOWEST = 31;
const FURTHER = 7;

/** The lid's top and size, and the laptop's foot, for a face `eyes` units under the middle of the body. */
export function lidFor(eyes: number): { top: number; width: number; height: number; foot: number } {
  const wanted = Math.max(eyes + CLEAR, 15);
  const further = clamp(wanted - LOWEST, 0, FURTHER);
  const top = Math.min(wanted, LOWEST + further);
  const foot = FOOT + further;
  const height = foot - HINGE - top;
  // A shorter lid is a smaller laptop, but never so narrow it reads as a plate.
  return { top, foot, height, width: mix(52, 62, clamp((height - 11) / 16, 0, 1)) };
}

/** A laptop seen from behind, open toward the mascot; `play` is how bright its screen is. */
export const laptop: Draw = (g, { play }, { base, shade, edge, glow, eyes }) => {
  const { top, width, height, foot } = lidFor(eyes);
  const half = width / 2;
  const lit = clamp(play, 0, 1);

  // The screen's light on the body just over the lid: it lightens what it
  // falls on, so it shows on a body of the agent's own color too. It is a
  // low band, so it never washes out the eyes above it.
  g.save();
  g.beginPath();
  g.rect(-half * 1.3, top - 26, width * 1.3, 26);
  g.clip();
  g.translate(0, top);
  g.scale(1, 0.3);
  const light = g.createRadialGradient(0, 0, 2, 0, 0, half * 1.05);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(0.3, glow);
  light.addColorStop(1, "transparent");
  g.globalCompositeOperation = "screen";
  g.globalAlpha *= 0.2 + 0.36 * lit;
  g.fillStyle = light;
  g.fillRect(-half * 1.3, -50, width * 1.3, 50);
  g.restore();

  // A soft shadow where it stands.
  g.save();
  g.globalAlpha *= 0.22;
  g.fillStyle = "#000";
  g.beginPath();
  g.ellipse(0, foot + 0.6, half + 5, 2.4, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // The hinge: the base behind the lid shows only as this edge.
  g.fillStyle = shade;
  g.beginPath();
  g.roundRect(-half - 3, foot - HINGE, width + 6, HINGE, [1, 1, 1.7, 1.7]);
  g.fill();

  // The back of the lid.
  g.fillStyle = base;
  g.beginPath();
  g.roundRect(-half, top, width, height, [5, 5, 1.2, 1.2]);
  g.fill();
  // A soft sheen from the top, so a dark lid still stands off a dark page.
  const sheen = g.createLinearGradient(0, top, 0, top + height);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.13)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0.02)");
  g.fillStyle = sheen;
  g.fill();
  g.strokeStyle = shade;
  g.lineWidth = 0.9;
  g.stroke();
  // Its lit top edge, the screen's light just over it.
  g.strokeStyle = edge;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-half + 4.5, top + 1.1);
  g.lineTo(half - 4.5, top + 1.1);
  g.stroke();
  g.save();
  g.globalAlpha *= 0.4 + 0.55 * lit;
  g.strokeStyle = glow;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-half + 6, top - 0.4);
  g.lineTo(half - 6, top - 0.4);
  g.stroke();
  g.restore();

  // The mark on its back, lit from inside by the screen.
  const markY = top + height * 0.48;
  const mark = clamp(height * 0.12, 1.8, 3);
  g.fillStyle = edge;
  g.globalAlpha *= 0.8;
  g.beginPath();
  g.arc(0, markY, mark, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha *= 0.4 + 0.6 * lit;
  g.fillStyle = glow;
  g.beginPath();
  g.arc(0, markY, mark * 0.62, 0, Math.PI * 2);
  g.fill();
};

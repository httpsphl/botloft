// A page to measure what working mascots cost (`?flame`, dev only): a row
// of small mascots, as in the list of bots, and one large, as in the chat
// header. `?flame&count=12` sets how many small ones. `&toy` shows the toy
// mascot (ToyAvatar.tsx) instead of the flame. The first `&moving=` work
// (all by default) and the rest are in `&rest=` (awake by default). The
// flame blinks and fidgets in its moments as in the app.

import { useEffect } from "react";
import { startEyeMoments } from "../features/bots/eyeMoments";
import { FlameAvatar } from "../features/bots/FlameAvatar";
import { startFidgets } from "../features/bots/fidgets";
import type { Mood } from "../features/bots/mascotMood";
import { ToyAvatar } from "../features/bots/toy/ToyAvatar";
import { TOY_SHAPES } from "../features/bots/toy/toyLook";

const COLORS = ["#ff7a59", "#5ec8ff", "#8b6bff", "#4ade5c", "#ff5fa8", "#3fe0c5", "#ffcf3f"];

const params = new URLSearchParams(window.location.search);
const count = Number(params.get("count")) || 8;
const toy = params.has("toy");
const rest = (params.get("rest") ?? "awake") as Mood;
const moving = params.has("moving") ? Number(params.get("moving")) : Number.POSITIVE_INFINITY;

function Mascot({ color, size, index }: { color: string; size: number; index: number }) {
  if (toy) {
    return (
      <ToyAvatar
        shape={TOY_SHAPES[index % TOY_SHAPES.length] ?? "flame"}
        color={color}
        size={size}
        mood={index < moving ? "working" : rest}
      />
    );
  }
  return <FlameAvatar color={color} size={size} mood={index < moving ? "working" : rest} />;
}

export function FlameBench() {
  useEffect(() => {
    if (toy) return;
    const stopEyes = startEyeMoments();
    const stopFidgets = startFidgets();
    return () => {
      stopEyes();
      stopFidgets();
    };
  }, []);
  return (
    <div style={{ padding: 32, display: "grid", gap: 24, background: "#111", minHeight: "100vh" }}>
      <Mascot color={COLORS[0] as string} size={96} index={0} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {Array.from({ length: count }, (_, index) => (
          <Mascot
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row
            key={index}
            color={COLORS[index % COLORS.length] as string}
            size={28}
            index={index + 1}
          />
        ))}
      </div>
    </div>
  );
}

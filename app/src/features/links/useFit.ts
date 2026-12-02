// How much the Connections map shrinks to fit its room (spec 10.4): never
// above its own size, and not below `MIN_SCALE`, where it scrolls instead.

import { useEffect, useState } from "react";

const MIN_SCALE = 0.6;
/** The room's padding, left out of what the map may take. */
const PADDING = 32;

export function useFit(width: number, height: number) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!node) {
      return;
    }
    const measure = () => setRoom({ w: node.clientWidth, h: node.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  const fits = room.w === 0 || width === 0;
  const scale = fits
    ? 1
    : Math.max(MIN_SCALE, Math.min(1, (room.w - PADDING) / width, (room.h - PADDING) / height));
  return { ref: setNode, scale };
}

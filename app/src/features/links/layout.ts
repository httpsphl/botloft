// Where the map puts each crew (spec 10.4): around an ellipse, the first
// one at the top, so a line between two crews never crosses a third.
// Sizes are in the map's own pixels; the page scales it to fit.

export interface Point {
  x: number;
  y: number;
}

export const NODE_W = 160;
export const NODE_H = 56;
/** Room between a line's end and the block it points at. */
const GAP = 8;
const MARGIN = 24;

export interface Placed {
  width: number;
  height: number;
  /** Each node's center, in the order given. */
  centers: Point[];
}

export function place(count: number): Placed {
  if (count === 0) {
    return { width: 0, height: 0, centers: [] };
  }
  if (count === 1) {
    return {
      width: NODE_W + 2 * MARGIN,
      height: NODE_H + 2 * MARGIN,
      centers: [{ x: NODE_W / 2 + MARGIN, y: NODE_H / 2 + MARGIN }],
    };
  }
  // Room around for every block and the lines between them, wider than
  // tall like the pane. Two crews sit side by side.
  const rx = Math.max(300, ((count * (NODE_W + 90)) / (2 * Math.PI)) * 1.25);
  const ry = Math.max(170, rx * 0.6);
  const width = 2 * rx + NODE_W + 2 * MARGIN;
  const height = (count === 2 ? 0 : 2 * ry) + NODE_H + 2 * MARGIN;
  const first = count === 2 ? Math.PI : -Math.PI / 2;
  const centers = Array.from({ length: count }, (_, i) => {
    const angle = first + (2 * Math.PI * i) / count;
    return {
      x: Math.round(width / 2 + rx * Math.cos(angle)),
      y: Math.round(height / 2 + ry * Math.sin(angle)),
    };
  });
  return { width, height, centers };
}

/** Where a line from `from` towards `to` leaves the block around `from`. */
function border(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) {
    return from;
  }
  const halfW = NODE_W / 2 + GAP;
  const halfH = NODE_H / 2 + GAP;
  const scale = Math.min(
    dx === 0 ? Number.POSITIVE_INFINITY : halfW / Math.abs(dx),
    dy === 0 ? Number.POSITIVE_INFINITY : halfH / Math.abs(dy),
  );
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/** The ends of the line between two blocks, just outside each one. */
export function lineEnds(a: Point, b: Point): [Point, Point] {
  return [border(a, b), border(b, a)];
}

export function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

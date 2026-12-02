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

/** Room between two assistants in their row, and above the row for its name. */
const ROW_GAP = 24;
export const BAND_LABEL = 28;

export interface Mapped {
  width: number;
  height: number;
  /** The crews' centers, around the ellipse. */
  crews: Point[];
  /** The assistants' centers, in rows under the ellipse. */
  solo: Point[];
  /** Where the assistants' band starts, its name at the top; `null` without one. */
  band: number | null;
}

/** The crews around the ellipse and the assistants (spec 46) in rows under it. */
export function placeAll(crews: number, solo: number): Mapped {
  const ring = place(crews);
  if (solo === 0) {
    return { ...ring, crews: ring.centers, solo: [], band: null };
  }
  const step = NODE_W + ROW_GAP;
  const fits = Math.floor((ring.width - 2 * MARGIN + ROW_GAP) / step);
  // As many as the ellipse is wide, and at least four when there are.
  const perRow = Math.max(Math.min(solo, 4), Math.min(solo, fits));
  const width = Math.max(ring.width, perRow * step - ROW_GAP + 2 * MARGIN);
  const shift = (width - ring.width) / 2;
  const band = crews > 0 ? ring.height : MARGIN;
  const rows = Math.ceil(solo / perRow);
  const centers = Array.from({ length: solo }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, solo - row * perRow);
    const start = (width - (inRow * step - ROW_GAP)) / 2 + NODE_W / 2;
    return {
      x: Math.round(start + (i % perRow) * step),
      y: Math.round(band + BAND_LABEL + NODE_H / 2 + row * (NODE_H + ROW_GAP)),
    };
  });
  return {
    width,
    height: band + BAND_LABEL + rows * (NODE_H + ROW_GAP) - ROW_GAP + MARGIN,
    crews: ring.centers.map(({ x, y }) => ({ x: x + shift, y })),
    solo: centers,
    band,
  };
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

// The flame's outline (mascotArt.ts) as points, for the toy mascot
// (toyLook.ts), which draws it in the design box of `bot-avatars`. The
// outline is made only of absolute M, C and Z commands, so each curve is
// walked at even steps into a polygon.

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TOKEN = /[MCZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

/** A point on the cubic from `a` to `d` with controls `b` and `c`, at `t`. */
function cubic(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return {
    x: w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x,
    y: w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y,
  };
}

/** About how long the cubic is, from a few chords. */
function lengthOf(a: Point, b: Point, c: Point, d: Point): number {
  let length = 0;
  let last = a;
  for (let i = 1; i <= 8; i++) {
    const next = cubic(a, b, c, d, i / 8);
    length += Math.hypot(next.x - last.x, next.y - last.y);
    last = next;
  }
  return length;
}

/** The shapes of the path `d` (each `M` starts one), as points about `step` apart. */
export function polygons(d: string, step: number): Point[][] {
  const tokens = d.match(TOKEN) ?? [];
  const shapes: Point[][] = [];
  let shape: Point[] = [];
  let at = 0;
  const number = () => Number(tokens[at++]);
  const point = () => ({ x: number(), y: number() });
  while (at < tokens.length) {
    const command = (tokens[at++] as string).toUpperCase();
    if (command === "M") {
      if (shape.length > 0) shapes.push(shape);
      shape = [point()];
    } else if (command === "C") {
      const start = shape[shape.length - 1] as Point;
      const [b, c, end] = [point(), point(), point()];
      const steps = Math.max(1, Math.ceil(lengthOf(start, b, c, end) / step));
      for (let i = 1; i <= steps; i++) shape.push(cubic(start, b, c, end, i / steps));
    } else if (command === "Z") {
      shapes.push(shape);
      shape = [];
    }
  }
  if (shape.length > 0) shapes.push(shape);
  return shapes;
}

/** The box around `shapes`. */
export function boxOf(shapes: readonly Point[][]): Box {
  let [left, top, right, bottom] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (const shape of shapes) {
    for (const { x, y } of shape) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The `M ... Z` pieces of the path `d`, each a path of its own. */
export function piecesOf(d: string): string[] {
  return d
    .split(/(?=M)/)
    .map((piece) => piece.trim())
    .filter(Boolean);
}

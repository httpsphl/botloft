// The arithmetic of looking into a picture (spec 15.1): how big it is and
// how far it is moved. All in pixels of the window, from the middle of the
// room the picture has.

export interface Point {
  x: number;
  y: number;
}

/** `scale` 1 is the whole picture; `x` and `y` are how far its middle is. */
export interface View extends Point {
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The whole picture, in the middle. */
export const WHOLE: View = { scale: 1, x: 0, y: 0 };
/** The least a picture can be brought closer, however small it is. */
const CLOSE = 4;
/** What a click on a point brings it to. */
const CLICK = 2.5;
/** How much of a drag past the edge the picture follows. */
const GIVE = 0.3;

/** How close `picture` goes, shown at `fitted`: to twice its own pixels. */
export function closest(picture: Size, fitted: Size): number {
  return fitted.width > 0 ? Math.max(CLOSE, (2 * picture.width) / fitted.width) : CLOSE;
}

/** How close a click brings it: to its own pixels, if they are further in. */
export function clickScale(picture: Size, fitted: Size): number {
  const own = fitted.width > 0 ? picture.width / fitted.width : 1;
  return Math.min(closest(picture, fitted), Math.max(CLICK, own));
}

/** `view` at `scale`, with what is under `point` still under it. */
export function zoomedAt(view: View, point: Point, scale: number): View {
  const by = scale / view.scale;
  return {
    scale,
    x: point.x - (point.x - view.x) * by,
    y: point.y - (point.y - view.y) * by,
  };
}

/** How far the picture can move each way before its edge comes in. */
function reach(scale: number, fitted: Size, room: Size): Point {
  return {
    x: Math.max(0, (fitted.width * scale - room.width) / 2),
    y: Math.max(0, (fitted.height * scale - room.height) / 2),
  };
}

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** The nearest view that leaves no edge inside, nor goes too close or far. */
export function settled(view: View, picture: Size, fitted: Size, room: Size): View {
  const scale = clamp(view.scale, 1, closest(picture, fitted));
  // Brought back to a size it can have around what is in the middle.
  const { x, y } = scale === view.scale ? view : zoomedAt(view, { x: 0, y: 0 }, scale);
  const most = reach(scale, fitted, room);
  // `+ 0`: never a minus zero.
  return { scale, x: clamp(x, -most.x, most.x) + 0, y: clamp(y, -most.y, most.y) + 0 };
}

/** `view` under a finger: past an edge it follows only a part of the way. */
export function stretched(view: View, fitted: Size, room: Size): View {
  const most = reach(view.scale, fitted, room);
  const pull = (value: number, limit: number) => {
    const over = Math.abs(value) - limit;
    return over <= 0 ? value : Math.sign(value) * (limit + over * GIVE);
  };
  return { scale: view.scale, x: pull(view.x, most.x), y: pull(view.y, most.y) };
}

/**
 * The way from `from` to `to`, `part` of it done. The size changes evenly to
 * the eye, and the move goes with it, so the point it is about stays put.
 */
export function between(from: View, to: View, part: number): View {
  const scale = from.scale * (to.scale / from.scale) ** part;
  const moved = from.scale === to.scale ? part : (scale - from.scale) / (to.scale - from.scale);
  return {
    scale,
    x: from.x + (to.x - from.x) * moved,
    y: from.y + (to.y - from.y) * moved,
  };
}

/** Whether nobody could tell the two apart. */
export function sameView(a: View, b: View): boolean {
  return (
    Math.abs(a.scale - b.scale) < 0.001 && Math.abs(a.x - b.x) < 0.3 && Math.abs(a.y - b.y) < 0.3
  );
}

// Looking into a picture with the mouse, a finger or two and the keyboard
// (spec 15.1). While a finger is down the picture is under it, one to one;
// everything else glides to where it should be, from wherever it is, so a
// new move always takes over from the last. It writes the picture's
// `transform` itself: no redraw of the page for a move.

import { lessMotion } from "../bots/eyeMoments";
import { Fingers } from "./fingers";
import {
  between,
  clickScale,
  closest,
  type Point,
  type Size,
  sameView,
  settled,
  stretched,
  type View,
  WHOLE,
  zoomedAt,
} from "./zoom";

/** How fast a glide closes in, in ms: it covers two thirds of the way in each. */
const PACE = 70;
/** A picture let go while moving slows down like this. */
const FLING = 325;
/** Below this it was put down, not thrown (px per ms). */
const THROWN = 0.15;
/** A press that moves less than this is a click. */
const STILL = 4;
/** The second click of a double click undoes nothing. */
const TWICE = 300;
/** What a press of a button or a key changes the size by. */
const PRESS = 1.5;
/** How far an arrow key moves the picture. */
const STEP = 80;

export interface Told {
  /** 100 is the whole picture. */
  percent: number;
  /** As close as it goes. */
  closest: boolean;
}

export class Zoomer {
  private view = WHOLE;
  /** Where the glide under way ends. */
  private goal = WHOLE;
  private pace = PACE;
  private frame = 0;
  private last = 0;
  private fingers = new Fingers();
  /** Where everything was when the fingers down now came down. */
  private held: { view: View; middle: Point; apart: number } | null = null;
  private moved = false;
  private clicked = Number.NEGATIVE_INFINITY;

  constructor(
    private room: HTMLElement,
    private picture: HTMLImageElement,
    private tell: (told: Told) => void,
  ) {}

  /** Listens on `root`, the whole viewer; the answer stops it. */
  attach(root: HTMLElement): () => void {
    const stop = new AbortController();
    const { signal } = stop;
    // Not passive: the page and the app must not zoom along.
    root.addEventListener("wheel", this.wheel, { passive: false, signal });
    root.addEventListener("keydown", this.key, { signal });
    root.addEventListener("pointerdown", this.down, { signal });
    root.addEventListener("pointermove", this.move, { signal });
    root.addEventListener("pointerup", this.up, { signal });
    root.addEventListener("pointercancel", this.up, { signal });
    this.picture.addEventListener("click", this.click, { signal });
    const watch =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => this.glide(this.settle(this.goal)));
    watch?.observe(this.room);
    return () => {
      stop.abort();
      watch?.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    };
  }

  /** One step closer, around the middle. */
  closer(): void {
    this.glide(this.at(this.goal.scale * PRESS, { x: 0, y: 0 }));
  }

  farther(): void {
    this.glide(this.at(this.goal.scale / PRESS, { x: 0, y: 0 }));
  }

  whole(): void {
    this.glide(WHOLE);
  }

  /** There at once: a key is pressed again and again, and nothing should lag. */
  private jump(to: View): void {
    this.rest(to);
    this.say(to.scale);
  }

  private get own(): Size {
    return { width: this.picture.naturalWidth, height: this.picture.naturalHeight };
  }

  /** The picture as it fits, before any zoom. */
  private get fitted(): Size {
    return { width: this.picture.offsetWidth, height: this.picture.offsetHeight };
  }

  private get space(): Size {
    return { width: this.room.clientWidth, height: this.room.clientHeight };
  }

  private settle(view: View): View {
    return settled(view, this.own, this.fitted, this.space);
  }

  /** The view at `scale` that keeps what is under `point` now. */
  private at(scale: number, point: Point): View {
    const most = closest(this.own, this.fitted);
    return this.settle(zoomedAt(this.view, point, Math.min(most, Math.max(1, scale))));
  }

  /** Where the pointer is, from the middle of the room, in the pixels the
   *  picture moves in. They are the ones on the screen, except on a page that
   *  a style enlarges, as the preview does (spec 15.3), and while the room
   *  still pops in. */
  private pointOf(event: MouseEvent): Point {
    const box = this.room.getBoundingClientRect();
    const larger = box.width / this.room.clientWidth || 1;
    return {
      x: (event.clientX - box.left - box.width / 2) / larger,
      y: (event.clientY - box.top - box.height / 2) / larger,
    };
  }

  private show(view: View): void {
    this.view = view;
    const { style, dataset } = this.picture;
    const whole = sameView(view, WHOLE);
    style.transform = whole
      ? ""
      : `translate(${view.x.toFixed(2)}px, ${view.y.toFixed(2)}px) scale(${view.scale.toFixed(4)})`;
    if (whole) {
      delete dataset.zoomed;
    } else {
      dataset.zoomed = "";
    }
  }

  private say(scale: number): void {
    const most = closest(this.own, this.fitted);
    this.tell({ percent: Math.round(scale * 100), closest: scale >= most - 0.001 });
  }

  private glide(to: View, pace = PACE): void {
    this.goal = to;
    this.pace = pace;
    this.say(to.scale);
    if (lessMotion() || sameView(this.view, to)) {
      this.rest(to);
      return;
    }
    if (this.frame === 0) {
      // Only while it moves: a picture kept on a layer of its own is not
      // drawn again at its new size, and stays blurred.
      this.picture.style.willChange = "transform";
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.step);
    }
  }

  private step = (now: number): void => {
    const part = 1 - Math.exp(-Math.max(0, now - this.last) / this.pace);
    this.last = now;
    const next = between(this.view, this.goal, part);
    if (sameView(next, this.goal)) {
      this.rest(this.goal);
      return;
    }
    this.show(next);
    this.frame = requestAnimationFrame(this.step);
  };

  /** Nothing moves by itself any more. */
  private rest(view: View): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.picture.style.willChange = "";
    this.goal = view;
    this.show(view);
  }

  private wheel = (event: WheelEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    const turned = event.deltaY * (event.deltaMode === 0 ? 1 : 32);
    // Two fingers closing on a touchpad come as a wheel with Ctrl.
    const factor = Math.exp(-turned * (event.ctrlKey ? 0.01 : 0.002));
    const to = this.at(this.goal.scale * factor, this.pointOf(event));
    if (Math.abs(turned) < 40) {
      // A touchpad sends many small turns: each one is a place already.
      this.jump(to);
    } else {
      this.glide(to);
    }
  };

  private key = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const pan = (x: number, y: number) =>
      this.jump(this.settle({ ...this.goal, x: this.goal.x + x, y: this.goal.y + y }));
    const size = (factor: number) => this.jump(this.at(this.goal.scale * factor, { x: 0, y: 0 }));
    const does: Record<string, () => void> = {
      "+": () => size(PRESS),
      "=": () => size(PRESS),
      "-": () => size(1 / PRESS),
      "0": () => this.jump(WHOLE),
      ArrowLeft: () => pan(STEP, 0),
      ArrowRight: () => pan(-STEP, 0),
      ArrowUp: () => pan(0, STEP),
      ArrowDown: () => pan(0, -STEP),
    };
    const act = does[event.key];
    if (act) {
      event.preventDefault();
      act();
    }
  };

  private down = (event: PointerEvent): void => {
    // A finger may come down beside the picture: two seldom both fit on it.
    const beside = event.target === event.currentTarget && event.pointerType === "touch";
    if (event.button !== 0 || !(event.target === this.picture || beside)) {
      return;
    }
    // Caught, even in the middle of a glide.
    this.rest(this.view);
    if (!beside) {
      this.picture.setPointerCapture?.(event.pointerId);
    }
    if (this.fingers.count === 0) {
      this.moved = false;
      this.fingers.went(null);
    }
    this.fingers.put(event.pointerId, this.pointOf(event));
    this.hold();
  };

  /** Starts counting from here: a finger came down, or one of two left. */
  private hold(): void {
    this.held = { view: this.view, ...this.fingers.hand() };
  }

  private move = (event: PointerEvent): void => {
    const { held } = this;
    if (!held || !this.fingers.has(event.pointerId)) {
      return;
    }
    this.fingers.put(event.pointerId, this.pointOf(event));
    const { middle, apart } = this.fingers.hand();
    const x = middle.x - held.middle.x;
    const y = middle.y - held.middle.y;
    if (!this.moved && this.fingers.count === 1 && Math.hypot(x, y) < STILL) {
      return;
    }
    if (!this.moved) {
      this.moved = true;
      this.picture.dataset.held = "";
      this.picture.style.willChange = "transform";
    }
    this.fingers.went(middle, event.timeStamp);
    let view = held.view;
    if (held.apart > 0 && apart > 0) {
      view = zoomedAt(view, held.middle, this.give((view.scale * apart) / held.apart));
      this.say(view.scale);
    }
    this.show(stretched({ ...view, x: view.x + x, y: view.y + y }, this.fitted, this.space));
  };

  /** A size past the ends, held back like a drag past an edge. */
  private give(scale: number): number {
    const most = closest(this.own, this.fitted);
    if (scale < 1) {
      return scale ** 0.4;
    }
    return scale > most ? most * (scale / most) ** 0.3 : scale;
  }

  private up = (event: PointerEvent): void => {
    if (!this.fingers.lift(event.pointerId)) {
      return;
    }
    if (this.fingers.count > 0) {
      this.hold();
      return;
    }
    this.held = null;
    delete this.picture.dataset.held;
    if (!this.moved) {
      return;
    }
    const speed = this.fingers.speed(event.timeStamp);
    const thrown = Math.hypot(speed.x, speed.y) > THROWN && !lessMotion();
    const { scale, x, y } = this.view;
    // It leaves the finger at the finger's speed and slows down from there.
    const to = thrown
      ? this.settle({ scale, x: x + speed.x * FLING, y: y + speed.y * FLING })
      : this.settle(this.view);
    this.glide(to, thrown ? FLING : PACE);
  };

  /** A click goes to that point; the next one, back to the whole picture. */
  private click = (event: MouseEvent): void => {
    event.stopPropagation();
    const twice = event.timeStamp - this.clicked < TWICE;
    if (this.moved || twice) {
      this.moved = false;
      return;
    }
    this.clicked = event.timeStamp;
    if (sameView(this.goal, WHOLE)) {
      this.glide(this.at(clickScale(this.own, this.fitted), this.pointOf(event)), PACE * 1.3);
    } else {
      this.whole();
    }
  };
}

// How a mascot moves (spec 44.4): our own rig, whose pose the package's
// renderer draws (toyLook.ts). Every part of the pose is a spring, so any
// move can interrupt any other and nothing ever jumps from one pose to the
// next. What it does is a script (an `Act`): a generator that aims the
// parts, taps and hops the body, and yields how many seconds to wait. One
// script runs on for its mood; another may play once over it. With no
// script, the mascot goes home: the still pose of its mood.

import type { BotAvatarPose } from "bot-avatars";
import { type Flight, liftOf, takeOff } from "./flight";
import { IN_HAND, NEAR, PARTS, SPRINGS } from "./parts";
import { clamp, mix, randomFrom, Spring } from "./spring";
import {
  type Act,
  type Aim,
  FRONT,
  type Held,
  type Hop,
  type Part,
  type Prop,
  type Stage,
} from "./stage";

const RAD = Math.PI / 180;
const BLINK_S = 0.17;
/** How far the head and the eyes turn to the pointer at full strength. */
const TO_POINTER = { yaw: 24, pitch: 13, lookX: 4.6, lookY: 4 };

export class ToyRig implements Stage {
  readonly pose: BotAvatarPose = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    x: 0,
    y: 0,
    sx: 1,
    sy: 1,
    eyeOpen: 1,
    blinkL: 0,
    blinkR: 0,
    lookX: 0,
    lookY: 0,
    breath: 0,
    laugh: 0,
    whirl: 0,
    whirlAngle: 0,
    w: [1, 0, 0],
  };
  /** The thing it holds, drawn over it. */
  readonly held: Held = { prop: null, out: 0, x: 0, y: 0, turn: 0, play: 0 };
  readonly random: () => number;
  private wanted: Prop | null = null;
  private readonly out = new Spring(0, 13, 0.62);
  private readonly parts: Record<Part, Spring>;
  private readonly pointer = {
    x: new Spring(0, 14, 1),
    y: new Spring(0, 14, 1),
    strength: new Spring(0, 9, 1),
  };
  /** Each mascot has its own tempo, so no two work in step. */
  private readonly tempo: number;
  private home: Aim;
  private act: Act | null = null;
  private script: Generator<number, void, void> | null = null;
  private once = false;
  /** What plays once is a small move of its own, which new work cuts short. */
  private light = false;
  private wait = 0;
  private flight: Flight | null = null;
  private blinkAt = -1;
  private nextBlink: number;
  private breathing = 0;

  constructor(seed: number, home: Aim = FRONT) {
    this.random = randomFrom(seed);
    this.tempo = 0.92 + 0.16 * this.random();
    this.nextBlink = 0.8 + 2 * this.random();
    this.breathing = this.random() * Math.PI * 2;
    this.home = home;
    this.parts = Object.fromEntries(
      PARTS.map((part) => [part, new Spring(home[part], ...SPRINGS[part])]),
    ) as Record<Part, Spring>;
    this.write();
  }

  /** The still pose it goes to when no script runs; `now` puts it there at once. */
  setHome(home: Aim, now = false): void {
    this.home = home;
    if (now) {
      this.flight = null;
      this.wanted = null;
      this.held.prop = null;
      this.out.jump(0);
      for (const part of PARTS) this.parts[part].jump(home[part]);
      this.write();
    } else if (!this.script) {
      this.aim(home);
    }
  }

  /** The script that runs on, over and over; `null` goes home. */
  keep(act: Act | null): void {
    if (this.act === act) return;
    this.act = act;
    if (!this.once || this.light) this.start(act, false);
  }

  /** Plays `act` once over the script that runs on, which starts over after it. A `light` one gives way to a new script. */
  play(act: Act, light = false): void {
    this.start(act, true);
    this.light = light;
  }

  /** Stops whatever it plays and goes home. */
  goHome(): void {
    this.act = null;
    this.start(null, false);
  }

  /** Playing a script that ends by itself. */
  get playing(): boolean {
    return this.once || this.flight !== null;
  }

  /** A script runs on and on (it works), and no other plays over it. */
  get busy(): boolean {
    return this.script !== null && !this.once;
  }

  get blinking(): boolean {
    return this.blinkAt >= 0;
  }

  /** At home, still, on the ground and with its eyes as they should be. */
  get rested(): boolean {
    if (this.script || this.flight || this.blinkAt >= 0) return false;
    if (!this.pointer.x.settled(0.03) || !this.pointer.y.settled(0.03)) return false;
    if (!this.pointer.strength.settled(0.03) || this.held.prop !== this.wanted) return false;
    if (!this.out.settled(0.03)) return false;
    return PARTS.every((part) => this.parts[part].settled(NEAR[part]));
  }

  private start(act: Act | null, once: boolean): void {
    // A script that needs a thing takes it out again before the next frame.
    this.hold(null);
    this.once = once && act !== null;
    this.light = false;
    this.script = act ? act(this) : null;
    this.wait = 0;
    if (!act) this.aim(this.home);
  }

  aim(to: Partial<Aim>, pace = 1): void {
    for (const part of PARTS) {
      const value = to[part];
      if (value === undefined) continue;
      this.parts[part].target = value;
      this.parts[part].pace = pace;
    }
  }

  tap(strength = 1): void {
    const { squash } = this.parts;
    // The same dip however fast the last move was.
    squash.velocity += 1.8 * strength * squash.pace;
  }

  blink(): void {
    if (this.blinkAt < 0) this.blinkAt = 0;
  }

  hold(prop: Prop | null): void {
    this.wanted = prop;
  }

  hop(hop: Hop): void {
    if (!this.flight) this.flight = takeOff(hop);
  }

  /** Looks there (-1 to 1 across its head) as hard as `strength`; 0 lets go. */
  setPointer(x: number, y: number, strength: number): void {
    // Lets go from where it looks, rather than through the middle.
    if (strength > 0) {
      this.pointer.x.target = clamp(x, -1.2, 1.2);
      this.pointer.y.target = clamp(y, -1.2, 1.2);
    }
    this.pointer.strength.target = clamp(strength, 0, 1);
  }

  /** Moves on by `dt` seconds. */
  update(dt: number): void {
    const step = Math.min(dt, 0.1) * this.tempo;
    this.direct(step);
    // A thing on its way out stays as it was: what the script aims by now is the next one's.
    const leaving = this.held.prop !== null && this.held.prop !== this.wanted;
    for (const part of PARTS) if (!leaving || !IN_HAND.includes(part)) this.parts[part].step(step);
    this.pointer.x.step(step);
    this.pointer.y.step(step);
    this.pointer.strength.step(step);
    this.lids(step);
    this.handle(step);
    this.breathing += (step * Math.PI * 2) / mix(3.4, 4.8, this.parts.doze.value);
    if (this.flight) this.fly(this.flight, step);
    this.write();
  }

  /** Runs the script as far as the time asks. */
  private direct(step: number): void {
    if (!this.script) return;
    this.wait -= step;
    for (let turns = 0; this.script && this.wait <= 0 && turns < 20; turns++) {
      const next = this.script.next();
      if (!next.done) this.wait += Math.max(0.01, next.value);
      else this.start(this.act, false);
    }
  }

  /** Puts away the thing it no longer wants, then takes out the one it does. */
  private handle(step: number): void {
    const { held, out } = this;
    if (held.prop !== this.wanted && out.value < 0.03) {
      held.prop = this.wanted;
      out.jump(0);
      // The next thing comes out where its script wants it, never where the last one was; with
      // none to come, its place is back home at once, with nothing left to settle.
      for (const part of IN_HAND)
        this.parts[part].jump(this.wanted ? this.parts[part].target : this.home[part]);
    }
    out.target = held.prop !== null && held.prop === this.wanted ? 1 : 0;
    // Put away without a bounce, slow enough to see it close.
    out.pace = out.target === 0 ? 0.95 : 1;
    out.step(step);
  }

  private lids(step: number): void {
    if (this.blinkAt >= 0) {
      this.blinkAt += step / BLINK_S;
      if (this.blinkAt >= 1) this.blinkAt = -1;
      return;
    }
    this.nextBlink -= step;
    if (this.nextBlink > 0) return;
    // Now and then twice in a row.
    this.nextBlink = this.random() < 0.18 ? 0.3 : 2.4 + 3.2 * this.random();
    if (this.parts.open.value > 0.35 && this.parts.doze.value < 0.3) this.blink();
  }

  private fly(flight: Flight, step: number): void {
    flight.at += step;
    if (flight.at < flight.crouch + flight.air) return;
    this.flight = null;
    // The weight of the landing goes into the body's spring, which wobbles it out.
    this.parts.squash.velocity += flight.land * (1.2 + 0.11 * flight.height);
  }

  /** The springs, the jump, the pointer and the breath as one pose. */
  private write(): void {
    const { parts, pose, held } = this;
    const at = (part: Part) => parts[part].value;
    const jump = liftOf(this.flight);
    const pull = this.pointer.strength.value;
    const toX = this.pointer.x.value;
    const toY = this.pointer.y.value;
    const breath = Math.sin(this.breathing);
    const doze = clamp(at("doze"), 0, 1);
    const squash = at("squash") + jump.squash - breath * mix(0.008, 0.04, doze);
    // The eyes go ahead of the head on their way to the side.
    const lead = clamp((parts.yaw.target - at("yaw")) * 0.06, -2.4, 2.4);
    pose.yaw = (mix(at("yaw"), TO_POINTER.yaw * toX, pull) + jump.spin) * RAD;
    pose.pitch = mix(at("pitch"), -TO_POINTER.pitch * toY, pull) * RAD;
    pose.roll = (at("roll") + jump.lean) * RAD;
    pose.x = at("x");
    pose.y = at("y") + jump.y;
    pose.sx = 1 + 0.72 * squash;
    pose.sy = 1 - squash;
    pose.lookX = mix(at("lookX") + lead, TO_POINTER.lookX * toX, pull);
    // The package's eyes go down the screen with a positive `lookY`; ours go up, as the head does.
    pose.lookY = -mix(at("lookY"), -TO_POINTER.lookY * toY, pull);
    pose.eyeOpen = clamp(at("open"), 0, 1);
    const lid = this.blinkAt >= 0 ? Math.sin(Math.PI * this.blinkAt) : 0;
    pose.blinkL = lid;
    pose.blinkR = lid;
    pose.laugh = clamp(at("smile"), 0, 1);
    pose.breath = breath;
    // The package's eyes: the smile belongs to its working face, the shut ones to its sleeping face.
    const smiling = pose.laugh > 0.01 ? 1 - doze : 0;
    pose.w[0] = 1 - doze - smiling;
    pose.w[1] = smiling;
    pose.w[2] = doze;
    held.out = Math.max(0, this.out.value);
    held.x = at("propX");
    held.y = at("propY");
    held.turn = at("propTurn");
    held.play = clamp(at("propPlay"), 0, 1);
  }
}

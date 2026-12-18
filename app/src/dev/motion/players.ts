// The ways a mascot may move, side by side in the motion lab
// (`?lab&motion`, dev only): today's, as the package moves it, and each new
// style on our own rig (features/bots/toy/motion).

import { type BotAvatarPose, BotAvatarSim } from "bot-avatars";
import type { Doing } from "../../features/bots/mascotLook";
import {
  call,
  cheer,
  FIDGETS,
  fallAsleep,
  HOMES,
  poke,
  wake,
} from "../../features/bots/toy/motion/moments";
import { ToyRig } from "../../features/bots/toy/motion/rig";
import type { Act, Held } from "../../features/bots/toy/motion/stage";
import { workLaptop } from "../../features/bots/toy/motion/workLaptop";
import { workObjects } from "../../features/bots/toy/motion/workObjects";
import { workTasks } from "../../features/bots/toy/motion/workTasks";

export const STYLES = ["today", "laptop", "objects", "tasks"] as const;
export type Style = (typeof STYLES)[number];

/** What the mascot goes through: a mood it stays in, or a moment once. */
export const SCENES = [
  "working",
  "awake",
  "waiting",
  "tired",
  "asleep",
  "wake",
  "cheer",
  "sleep",
  "call",
  "poke",
] as const;
export type Scene = (typeof SCENES)[number];

export interface Player {
  readonly pose: BotAvatarPose;
  /** What it holds, drawn over it. */
  readonly held: Held | null;
  update(dt: number): void;
  show(scene: Scene, doing: Doing | null): void;
}

class Today implements Player {
  readonly held = null;
  private readonly sim: BotAvatarSim;

  constructor(seed: number) {
    this.sim = new BotAvatarSim(seed, "default");
  }

  get pose(): BotAvatarPose {
    return this.sim.pose;
  }

  update(dt: number): void {
    this.sim.update(dt);
  }

  show(scene: Scene): void {
    if (scene === "working") this.sim.setState("working");
    else if (scene === "asleep" || scene === "sleep") this.sim.setState("sleeping");
    else if (scene === "cheer") {
      this.sim.setState("sleeping");
      this.sim.poke();
    } else {
      if (scene === "wake") this.sim.setState("sleeping", true);
      this.sim.setState("default");
      if (scene === "poke") this.sim.poke();
    }
  }
}

const WORK: Record<Exclude<Style, "today">, (doing: Doing | null) => Act> = {
  tasks: workTasks,
  laptop: workLaptop,
  objects: workObjects,
};

/** The mood's small moments one after another, with a rest in between. */
function idling(acts: Act[], rest: number): Act {
  return function* (stage) {
    for (;;) {
      yield rest * (0.6 + 0.8 * stage.random());
      const act = acts[Math.floor(stage.random() * acts.length)];
      if (act) yield* act(stage);
    }
  };
}

class Ours implements Player {
  readonly rig: ToyRig;

  constructor(
    seed: number,
    private readonly style: Exclude<Style, "today">,
  ) {
    this.rig = new ToyRig(seed);
  }

  get pose(): BotAvatarPose {
    return this.rig.pose;
  }

  get held(): Held {
    return this.rig.held;
  }

  update(dt: number): void {
    this.rig.update(dt);
  }

  show(scene: Scene, doing: Doing | null): void {
    const { rig } = this;
    switch (scene) {
      case "working":
        rig.setHome(HOMES.awake);
        rig.keep(WORK[this.style](doing));
        return;
      case "awake":
      case "waiting":
      case "tired":
      case "asleep":
        rig.setHome(HOMES[scene]);
        rig.keep(null);
        rig.keep(idling(FIDGETS[scene], 1.6));
        return;
      case "wake":
        rig.keep(null);
        rig.setHome(HOMES.asleep, true);
        rig.setHome(HOMES.awake);
        rig.play(wake);
        return;
      case "cheer":
        rig.keep(null);
        rig.setHome(HOMES.awake);
        rig.play(cheer);
        return;
      case "sleep":
        rig.keep(null);
        rig.setHome(HOMES.asleep);
        rig.play(fallAsleep);
        return;
      case "call":
        rig.keep(null);
        rig.setHome(HOMES.waiting);
        rig.play(call);
        return;
      case "poke":
        rig.keep(null);
        rig.setHome(HOMES.awake);
        rig.play(poke);
        return;
    }
  }
}

export function player(style: Style, seed: number): Player {
  return style === "today" ? new Today(seed) : new Ours(seed, style);
}

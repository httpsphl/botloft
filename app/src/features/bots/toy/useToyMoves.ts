// Plays a toy's moods on its rig (toyMoves.ts says which scripts): a change
// of mood or of task, a glance at another mascot, a worried spell, a click.
// Where nobody would see it move (`still`, less motion, out of view, the
// window out of sight or without focus), it stands in the pose of its mood
// at once instead, so no moment plays late when it comes back into view.

import { type RefObject, useEffect, useRef } from "react";
import { lessMotion } from "../eyeMoments";
import type { Doing, Face } from "../mascotLook";
import type { Mood } from "../mascotMood";
import { GLANCE_MS } from "../useGlance";
import { poke } from "./motion/moments";
import type { ToyRig } from "./motion/rig";
import { finishLater } from "./toyBake";
import { keepMoving, liven, type Toy, watched } from "./toyClock";
import { changeOf, homeOf, workOf } from "./toyMoves";
import { ahead } from "./toyPose";

export function useToyMoves(
  toy: RefObject<Toy | null>,
  rig: ToyRig,
  {
    mood,
    doing,
    starting,
    still,
    face,
    gaze,
  }: {
    mood: Mood | undefined;
    doing: Doing | null;
    starting: boolean;
    still: boolean;
    face: Face | null;
    gaze: { x: number; y: number } | null;
  },
): { poke(): void } {
  const last = useRef({ mood, starting });
  const work = workOf(mood, doing);
  const shown = useRef({ mood, work, still });

  useEffect(() => {
    const before = last.current;
    last.current = { mood, starting };
    const mine = toy.current;
    if (!mine) return;
    // Worried, its eyes dart for as long as that face lasts (toyFace.ts).
    keepMoving(mine, (work !== null || face === "worried") && !still);
    // It showed up like this: its rig stands there already.
    const was = shown.current;
    if (was.mood === mood && was.work === work && was.still === still) return;
    shown.current = { mood, work, still };
    if (!still && was.mood === mood && was.still === still && !watched(mine)) {
      // Only its task is new and nobody looks: no new picture, its script starts when somebody does.
      rig.keep(work);
      return;
    }
    if (still || !watched(mine)) {
      // Whatever it played is over; from the start of its script, so it holds what it works with.
      rig.goHome();
      rig.setHome(homeOf(mood), true);
      rig.keep(work);
      ahead(rig);
      finishLater(mine);
      return;
    }
    rig.setHome(homeOf(mood));
    rig.keep(work);
    const change = changeOf(before, mood);
    if (change) rig.play(change);
    liven(mine);
  }, [toy, rig, mood, starting, work, still, face]);

  // A glance: head and eyes toward the other mascot while it lasts.
  const gazeX = gaze?.x ?? null;
  const gazeY = gaze?.y ?? null;
  useEffect(() => {
    const mine = toy.current;
    if (!mine || still || gazeX === null || gazeY === null) return;
    rig.setPointer(gazeX, gazeY, 1);
    liven(mine, GLANCE_MS);
    return () => {
      rig.setPointer(0, 0, 0);
      liven(mine);
    };
  }, [toy, rig, gazeX, gazeY, still]);

  return {
    /** A click: a start, whatever it is doing. */
    poke() {
      if (!toy.current || still || lessMotion()) return;
      rig.play(poke);
      liven(toy.current);
    },
  };
}

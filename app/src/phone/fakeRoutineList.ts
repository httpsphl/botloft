// The made-up computer's routines (spec 28.17), for the tests and the
// preview: asked for, the list comes at once; turned on or off, the routine
// comes back changed, as the real computer sends it.

import type { PhoneRoutine, PhoneRoutineDetail, ToPhone } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";
import { RoutinesTalk } from "./routinesTalk";
import type { Acted } from "./turnTalk";

export class FakeRoutines {
  /** The routines on the made-up computer, the oldest first. */
  list: PhoneRoutine[] = [];
  /** What each routine asks and its runs, by id; a plain one otherwise. */
  readonly details: Record<string, PhoneRoutineDetail> = {};
  /** The answer to the next on or off. */
  answer: Acted = { ok: true };
  private readonly talk: RoutinesTalk;

  constructor(
    get: () => PhoneState,
    set: (change: Partial<PhoneState>) => void,
    private readonly called: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {
    this.talk = new RoutinesTalk(
      get,
      set,
      async () => sendable(),
      async () => ({ ok: false }),
    );
  }

  /** Plays what the computer sends about the routines. */
  handle = (message: ToPhone): boolean => this.talk.handle(message);

  ask = async (): Promise<void> => {
    this.called("askRoutines", []);
    if (this.sendable()) {
      this.handle({ t: "routines", routines: this.list.map((one) => ({ ...one })), first: true });
    }
  };

  detail = async (routineId: string): Promise<PhoneRoutineDetail | null> => {
    this.called("routineDetail", [routineId]);
    if (!this.sendable() || !this.list.some((one) => one.id === routineId)) {
      return null;
    }
    return this.details[routineId] ?? { prompt: "Summarize what changed.", cut: false, runs: [] };
  };

  setEnabled = async (routineId: string, enabled: boolean): Promise<Acted> => {
    this.called("setRoutine", [routineId, enabled]);
    if (!this.sendable()) {
      return { ok: false, reason: "offline" };
    }
    const routine = this.list.find((one) => one.id === routineId);
    if (!routine) {
      return { ok: false, reason: "not_found" };
    }
    if (!this.answer.ok) {
      return this.answer;
    }
    routine.enabled = enabled;
    // Off, it has no next time; on again, the test's own time stays.
    if (!enabled) {
      routine.nextRunAt = null;
    }
    this.handle({ t: "routine", routine: { ...routine } });
    return { ok: true };
  };
}

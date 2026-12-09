// The owner's routines on the phone (spec 28.17): the list, asked for when
// the tab opens and kept current by `routine` and `routine.gone`; what one
// asks with its last runs; and turning one on or off. In memory only.

import type { FromPhone, PhoneRoutine, PhoneRoutineDetail, ToPhone } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";
import { type Acted, Waiting } from "./turnTalk";

/** The part of the phone's state that is about the routines. */
export interface RoutinesPart {
  /** The oldest first, as the computer lists them. */
  routines: PhoneRoutine[];
  routinesLoaded: boolean;
}

export const noRoutines: RoutinesPart = { routines: [], routinesLoaded: false };

export class RoutinesTalk {
  private counter = 0;
  private readonly details = new Waiting<PhoneRoutineDetail | false>();

  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly act: (
      kind: string,
      message: (clientId: string) => FromPhone,
    ) => Promise<Acted>,
  ) {}

  ask = async (): Promise<void> => {
    await this.send({ t: "routines" });
  };

  /** What it asks and its last runs; `null` when they did not come or it is gone. */
  async detail(routineId: string): Promise<PhoneRoutineDetail | null> {
    this.counter += 1;
    const req = this.counter;
    const ask = () => this.send({ t: "routine.detail", req, routineId });
    return (await this.details.ask(String(req), ask)) || null;
  }

  setEnabled(routineId: string, enabled: boolean): Promise<Acted> {
    return this.act("routine", (clientId) => ({ t: "routine.set", clientId, routineId, enabled }));
  }

  handle(message: ToPhone): boolean {
    switch (message.t) {
      case "routines": {
        const before = message.first ? [] : this.get().routines;
        this.set({ routines: [...before, ...message.routines], routinesLoaded: true });
        return true;
      }
      case "routine": {
        const { routine } = message;
        const now = this.get().routines;
        const routines = now.some((one) => one.id === routine.id)
          ? now.map((one) => (one.id === routine.id ? routine : one))
          : [...now, routine];
        this.set({ routines });
        return true;
      }
      case "routine.gone":
        this.set({ routines: this.get().routines.filter((one) => one.id !== message.routineId) });
        return true;
      case "routine.detail":
        this.details.settle(String(message.req), message.detail ?? false);
        return true;
      default:
        return false;
    }
  }

  dispose(): void {
    this.details.dispose();
  }
}

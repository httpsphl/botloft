// The owner's routines on the phone (spec 28.17): the list, asked for when
// the tab opens and kept current by `routine` and `routine.gone`; what one
// asks with its last runs; and turning one on or off. In memory only, but
// for the name and the page of those in Claude's cloud (spec 54.8).

import type { FromPhone, PhoneRoutine, PhoneRoutineDetail, ToPhone } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";
import type { KeptRoutine } from "./store";
import { type Acted, CLAUDE_WAIT, Waiting } from "./turnTalk";

/** The part of the phone's state that is about the routines. */
export interface RoutinesPart {
  /** The oldest first, as the computer lists them. */
  routines: PhoneRoutine[];
  routinesLoaded: boolean;
  /** Those that run in Claude's cloud, known with the computer off too. */
  keptCloud: KeptRoutine[];
}

export const noRoutines: RoutinesPart = {
  routines: [],
  routinesLoaded: false,
  keptCloud: [],
};

/** The ones that run on their own in Claude's cloud, as the phone keeps them. */
function inCloud(routines: PhoneRoutine[]): KeptRoutine[] {
  return routines.flatMap(({ id, name, enabled, cloudUrl }) =>
    enabled && cloudUrl?.startsWith("https://claude.ai/") ? [{ id, name, url: cloudUrl }] : [],
  );
}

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
      wait?: number,
    ) => Promise<Acted>,
    /** Keeps those in Claude's cloud between visits. */
    private readonly keep: (cloud: KeptRoutine[]) => void = () => {},
  ) {}

  private put(routines: PhoneRoutine[]): void {
    const keptCloud = inCloud(routines);
    const changed = JSON.stringify(keptCloud) !== JSON.stringify(this.get().keptCloud);
    this.set({ routines, keptCloud });
    if (changed) {
      this.keep(keptCloud);
    }
  }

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
    const cloud = this.get().routines.some((one) => one.id === routineId && one.cloudUrl);
    return this.act(
      "routine",
      (clientId) => ({ t: "routine.set", clientId, routineId, enabled }),
      cloud ? CLAUDE_WAIT : undefined,
    );
  }

  handle(message: ToPhone): boolean {
    switch (message.t) {
      case "routines": {
        const before = message.first ? [] : this.get().routines;
        this.set({ routinesLoaded: true });
        this.put([...before, ...message.routines]);
        return true;
      }
      case "routine": {
        const { routine } = message;
        const now = this.get().routines;
        const routines = now.some((one) => one.id === routine.id)
          ? now.map((one) => (one.id === routine.id ? routine : one))
          : [...now, routine];
        this.put(routines);
        return true;
      }
      case "routine.gone":
        this.put(this.get().routines.filter((one) => one.id !== message.routineId));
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

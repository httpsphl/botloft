// The fake daemon's automatic copies (spec 47.5), in memory. They are on
// while the account and its key are here; the page never sends anything:
// `setFakeAutoBackup` plays what the real loop would report.

import type { FakeBotloft, Handlers } from "./fake";
import type { AutoBackupStatus } from "./protocol.gen";

type AutoMethods = Extract<keyof Handlers, `autobackup.${string}`>;

const HOUR = 3600 * 1000;

const states = new WeakMap<FakeBotloft, AutoBackupStatus>();

function stateOf(fake: FakeBotloft): AutoBackupStatus {
  let state = states.get(fake);
  if (!state) {
    // On: the fake starts in the account, with its key (spec 47.7).
    state = { enabled: true };
    states.set(fake, state);
  }
  return state;
}

function told(fake: FakeBotloft): AutoBackupStatus {
  const status = { ...stateOf(fake) };
  fake.emit({ name: "autobackup.changed", params: status });
  return status;
}

/** Plays a change the loop makes, such as a copy sent or a failed try. */
export function setFakeAutoBackup(fake: FakeBotloft, patch: Partial<AutoBackupStatus>): void {
  Object.assign(stateOf(fake), patch);
  told(fake);
}

/** The account and its key are here, or no longer: on or off. */
export function fakeAutoBackupOn(fake: FakeBotloft, on: boolean): void {
  const state = stateOf(fake);
  state.enabled = on;
  if (!on) {
    delete state.nextAt;
    delete state.lastOkAt;
    delete state.lastError;
  }
  told(fake);
}

export function autoBackupHandlers(fake: FakeBotloft): Pick<Handlers, AutoMethods> {
  const state = stateOf(fake);
  return {
    "autobackup.status": () => ({ ...state }),
  };
}

/** What a copy sent just now looks like to the screen. */
export function fakeAutoBackupSent(fake: FakeBotloft): void {
  setFakeAutoBackup(fake, { lastOkAt: fake.now, nextAt: fake.now + HOUR });
  delete stateOf(fake).lastError;
}

// The fake daemon's full backups in the owner's Google Drive (spec 47.11),
// all in memory. `fakeDriveNeedsGoogle` plays Botloft holding no Drive
// access: every call answers `needs_google` until `drive.connect` was called
// and `finishFakeDrive` played the owner picking a Google account and saying
// yes on Google's page; that account keeps the backups from then on.

import type { FakeBotloft, Handlers } from "./fake";
import { fakeSignedIn, setFakeDriveAccount } from "./fakeCloud";
import { type DriveBackup, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

type DriveMethods = Extract<keyof Handlers, `drive.${string}`>;

/** Google's page `drive.connect` gives. */
export const FAKE_DRIVE_URL =
  "https://accounts.google.example/o/oauth2/v2/auth?client_id=fake&scope=drive.appdata";
const HERE = "PC da Ana";
const SIZE = 3_456_789_012;

interface DriveState {
  backups: DriveBackup[];
  next: number;
  /** Botloft holds no Drive access right now. */
  needsGoogle: boolean;
  /** Google's page is open, from `drive.connect`. */
  connecting: boolean;
}

const states = new WeakMap<FakeBotloft, DriveState>();

function stateOf(fake: FakeBotloft): DriveState {
  let state = states.get(fake);
  if (!state) {
    state = { backups: [], next: 1, needsGoogle: false, connecting: false };
    states.set(fake, state);
  }
  return state;
}

function refused(reason: string, message: string): RpcError {
  return new RpcError(RpcErrorCode.validation, message, reason);
}

/** Botloft holds no Drive access (or it ran out): calls need Google's page first. */
export function fakeDriveNeedsGoogle(fake: FakeBotloft, needs = true): void {
  stateOf(fake).needsGoogle = needs;
}

/** The owner finishes on Google's page: yes with the Google `account`, or no
 * for `reason`. */
export function finishFakeDrive(
  fake: FakeBotloft,
  { ok = true, reason = "", account = "ana@exemplo.com" } = {},
): void {
  const state = stateOf(fake);
  if (!state.connecting) return;
  state.connecting = false;
  if (ok) {
    state.needsGoogle = false;
    setFakeDriveAccount(fake, account);
  }
  fake.emit({ name: "drive.connected", params: ok ? { ok } : { ok, reason } });
}

/** A backup already in the Drive, made by `device` (this computer, `here`). */
export function addFakeDriveBackup(
  fake: FakeBotloft,
  { device = HERE, here = false, size = SIZE, created = fake.now } = {},
): DriveBackup {
  const state = stateOf(fake);
  const made: DriveBackup = { id: `drv_fake${state.next++}`, size, created, device };
  if (here) made.fromHere = true;
  state.backups = [made, ...state.backups].sort((a, b) => b.created - a.created);
  return made;
}

export function driveHandlers(fake: FakeBotloft): Pick<Handlers, DriveMethods> {
  const state = stateOf(fake);
  const ready = () => {
    if (!fakeSignedIn(fake)) throw refused("not_signed_in", "not signed in");
    if (state.needsGoogle) throw refused("needs_google", "no Drive access right now");
  };
  return {
    "drive.connect": () => {
      if (!fakeSignedIn(fake)) throw refused("not_signed_in", "not signed in");
      state.connecting = true;
      return { url: FAKE_DRIVE_URL };
    },
    "drive.backups": () => {
      ready();
      return { backups: [...state.backups] };
    },
    "drive.backup": () => {
      ready();
      fake.emit({
        name: "cloud.progress",
        params: { direction: "upload", sent: SIZE, total: SIZE },
      });
      return addFakeDriveBackup(fake, { here: true });
    },
    "drive.download": ({ id }) => {
      ready();
      const backup = state.backups.find((each) => each.id === id);
      if (!backup) throw refused("not_found", "there is no such backup");
      fake.emit({
        name: "cloud.progress",
        params: { direction: "download", sent: backup.size, total: backup.size },
      });
      // Sealed with the account's key, like a cloud copy (spec 47.2).
      return {
        path: "C:\\Users\\owner\\AppData\\Local\\Botloft\\cloud-download\\drive-full.botloft",
      };
    },
    "drive.delete": ({ id }) => {
      ready();
      state.backups = state.backups.filter((backup) => backup.id !== id);
      return null;
    },
  };
}

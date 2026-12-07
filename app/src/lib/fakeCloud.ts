// The fake daemon's account and cloud copies (spec 27.5), all in memory. It
// starts in the account, as every Botloft is (spec 47.7); `signOutFakeCloud`
// plays a computer without one, whose sign-in waits until `openFakeCloudLink`
// plays the owner opening the link in the e-mail, or `finishFakeGoogle` the
// owner finishing on Google's page (47.3). Nothing leaves the page.

import type { FakeBotloft, Handlers } from "./fake";
import { fakeAutoBackupOn, fakeAutoBackupSent } from "./fakeAutoBackup";
import { keyRequestHandlers } from "./fakeCloudKey";
import { fakeProfile, forgetFakeProfile, profileHandlers } from "./fakeCloudProfile";
import { forgetFakePhones } from "./fakeMobile";
import { type CloudCopy, type CloudStatus, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

type CloudMethods = Extract<keyof Handlers, `cloud.${string}`>;

const URL = "https://cloud.botloft.example";
/** The recovery code `cloud.recovery_create` gives (spec 47.4). */
export const FAKE_RECOVERY_CODE = "7K3M-Q9TB-WX2D-HJ5R-4ZPN-8FVC-E6GA-YS1T";
/** The id of the account's key the fake seals with. */
export const FAKE_KEY_ID = "00112233445566aa";
const COMPUTER = "PC da Ana";
const QUOTA = 200 * 1024 * 1024;
const COPY_SIZE = 48_000;

interface CloudState {
  signedIn: boolean;
  email: string | null;
  /** The e-mail a waiting sign-in went to. */
  pending: string | null;
  /** A Google sign-in waits for Google's page. */
  google: boolean;
  /** The account signs in with Google (spec 47.3). */
  withGoogle: boolean;
  /** The owner's Drive keeps the key, as the last Google sign-in here saw it. */
  keyInDrive: boolean | null;
  /** The Google account whose Drive keeps the full backups (spec 47.11). */
  driveAccount: string | null;
  /** This computer has the account's key (spec 47.2). */
  key: "ready" | "missing";
  /** The account keeps the key sealed with a recovery code. */
  recovery: boolean;
  copies: CloudCopy[];
  next: number;
}

const states = new WeakMap<FakeBotloft, CloudState>();

function stateOf(fake: FakeBotloft): CloudState {
  let state = states.get(fake);
  if (!state) {
    state = {
      signedIn: true,
      email: "ana@exemplo.com",
      pending: null,
      google: false,
      withGoogle: false,
      keyInDrive: null,
      driveAccount: null,
      key: "ready",
      recovery: false,
      copies: [],
      next: 1,
    };
    states.set(fake, state);
  }
  return state;
}

function refused(reason: string, message: string): RpcError {
  return new RpcError(RpcErrorCode.validation, message, reason);
}

function signedIn(state: CloudState): void {
  if (!state.signedIn) throw refused("not_signed_in", "sign in to the account first");
}

/** Whether the fake is signed in to the account. */
export function fakeSignedIn(fake: FakeBotloft): boolean {
  return stateOf(fake).signedIn;
}

/** The owner opens the link in the e-mail: the waiting sign-in finishes. */
export function openFakeCloudLink(fake: FakeBotloft): void {
  const state = stateOf(fake);
  if (!state.pending) return;
  signIn(fake, state, state.pending);
}

function signIn(fake: FakeBotloft, state: CloudState, email: string): void {
  state.signedIn = true;
  state.email = email;
  state.pending = null;
  state.google = false;
  fakeAutoBackupOn(fake, state.key === "ready");
  fake.emit({ name: "cloud.signed_in", params: { email } });
}

/** A computer without an account: the gate asks for one (spec 47.7). */
export function signOutFakeCloud(fake: FakeBotloft): void {
  const state = stateOf(fake);
  state.signedIn = false;
  state.email = null;
  fakeAutoBackupOn(fake, false);
}

/** The account signs in with Google (spec 47.3), or with e-mail links only. */
export function setFakeGoogleAccount(fake: FakeBotloft, withGoogle: boolean): void {
  const state = stateOf(fake);
  state.withGoogle = withGoogle;
  // Signed in with Google: its own Drive keeps the backups, as in the daemon.
  state.driveAccount = withGoogle ? state.email : null;
}

/** The Google account picked on Google's page for the full backups. */
export function setFakeDriveAccount(fake: FakeBotloft, email: string | null): void {
  stateOf(fake).driveAccount = email;
}

/** This computer has the account's key, or the account has one it lacks. */
export function setFakeCloudKey(fake: FakeBotloft, key: "ready" | "missing"): void {
  const state = stateOf(fake);
  state.key = key;
  fakeAutoBackupOn(fake, state.signedIn && key === "ready");
}

/** A copy another computer sent: sealed with the account's key, or, `old`,
 * with a passphrase before there was one (spec 47.5); `here`, one this
 * computer sent itself. */
export function addFakeCloudCopy(fake: FakeBotloft, { old = false, here = false } = {}): CloudCopy {
  const state = stateOf(fake);
  const made: CloudCopy = { id: `cpy_fake${state.next++}`, size: COPY_SIZE, created: fake.now };
  if (!old) {
    made.device = COMPUTER;
    made.keyId = FAKE_KEY_ID;
  }
  if (here) made.fromHere = true;
  state.copies = [made, ...state.copies].slice(0, 5);
  return made;
}

/** The owner picks their Google account on Google's page; `drive: false`,
 * they untick the Drive folder there. */
export function finishFakeGoogle(
  fake: FakeBotloft,
  email = "ana@exemplo.com",
  { drive = true } = {},
): void {
  const state = stateOf(fake);
  if (!state.google) return;
  state.withGoogle = true;
  state.keyInDrive = drive;
  if (drive && !state.driveAccount) state.driveAccount = email;
  signIn(fake, state, email);
}

/** Google's page did not end in the account, for `reason`. */
export function failFakeGoogle(fake: FakeBotloft, reason: string): void {
  const state = stateOf(fake);
  state.google = false;
  fake.emit({ name: "cloud.signin_failed", params: { reason } });
}

/** The link ran out before the owner opened it. */
export function expireFakeCloudLink(fake: FakeBotloft): void {
  const state = stateOf(fake);
  if (!state.pending) return;
  state.pending = null;
  fake.emit({ name: "cloud.signin_expired", params: null });
}

export function cloudHandlers(fake: FakeBotloft): Pick<Handlers, CloudMethods> {
  const state = stateOf(fake);
  const used = () => state.copies.reduce((sum, copy) => sum + copy.size, 0);
  return {
    "cloud.status": () => {
      const status: CloudStatus = {
        url: URL,
        signedIn: state.signedIn,
        pending: state.pending !== null || state.google,
        google: true,
      };
      if (state.signedIn && state.email) {
        status.email = state.email;
        status.used = used();
        status.quota = QUOTA;
        status.key = state.key;
        status.recovery = state.recovery;
        status.withGoogle = state.withGoogle;
        if (state.keyInDrive !== null) status.keyInDrive = state.keyInDrive;
        if (state.driveAccount) status.driveAccount = state.driveAccount;
        const profile = fakeProfile(fake);
        if (profile.name) status.name = profile.name;
        if (profile.photoAt !== null) status.photoAt = profile.photoAt;
      }
      return status;
    },
    "cloud.status_quick": () => {
      const status: CloudStatus = {
        url: URL,
        signedIn: state.signedIn,
        pending: state.pending !== null || state.google,
        google: true,
      };
      if (state.signedIn && state.email) {
        status.email = state.email;
        if (state.driveAccount) status.driveAccount = state.driveAccount;
        const profile = fakeProfile(fake);
        if (profile.name) status.name = profile.name;
        if (profile.photoAt !== null) status.photoAt = profile.photoAt;
      }
      return status;
    },
    "cloud.signin": ({ email }) => {
      if (!email.includes("@")) throw refused("bad_email", "that is not an e-mail address");
      state.pending = email.trim().toLowerCase();
      return { wait: 600 };
    },
    "cloud.signin_google": () => {
      state.pending = null;
      state.google = true;
      return { url: "https://accounts.google.example/o/oauth2/v2/auth?client_id=fake" };
    },
    "cloud.signin_cancel": () => {
      state.pending = null;
      state.google = false;
      return null;
    },
    "cloud.signout": () => {
      fakeAutoBackupOn(fake, false);
      forgetFakeProfile(fake);
      forgetFakePhones(fake);
      state.signedIn = false;
      state.email = null;
      state.pending = null;
      state.google = false;
      state.withGoogle = false;
      state.driveAccount = null;
      fake.emit({ name: "cloud.signed_out", params: null });
      return null;
    },
    "cloud.upload": () => {
      signedIn(state);
      if (state.key !== "ready") throw refused("no_key", "this computer has no key yet");
      // Only the newest five are kept (spec 27.2).
      const copy = addFakeCloudCopy(fake);
      fake.emit({
        name: "cloud.progress",
        params: { direction: "upload", sent: COPY_SIZE, total: COPY_SIZE },
      });
      fakeAutoBackupSent(fake);
      return copy;
    },
    "cloud.recovery_create": () => {
      signedIn(state);
      if (state.key !== "ready") throw refused("no_key", "this computer has no key yet");
      state.recovery = true;
      return { code: FAKE_RECOVERY_CODE };
    },
    "cloud.recovery_use": ({ code }) => {
      signedIn(state);
      const plain = (text: string) => text.toUpperCase().replace(/[^0-9A-Z]/g, "");
      if (!state.recovery) throw refused("no_recovery", "the account has no recovery code");
      if (plain(code) !== plain(FAKE_RECOVERY_CODE)) {
        throw refused("wrong_code", "that recovery code does not open the key");
      }
      setFakeCloudKey(fake, "ready");
      return null;
    },
    "cloud.key_reset": () => {
      signedIn(state);
      state.recovery = false;
      setFakeCloudKey(fake, "ready");
      return null;
    },
    "cloud.copies": () => {
      signedIn(state);
      return { copies: [...state.copies] };
    },
    "cloud.download": ({ id }) => {
      signedIn(state);
      if (!state.copies.some((copy) => copy.id === id)) {
        throw refused("not_found", "there is no such copy");
      }
      return { path: "C:\\Users\\owner\\AppData\\Local\\Botloft\\cloud-download\\copy.botloft" };
    },
    "cloud.delete": ({ id }) => {
      signedIn(state);
      state.copies = state.copies.filter((copy) => copy.id !== id);
      return null;
    },
    ...keyRequestHandlers(fake),
    ...profileHandlers(fake),
    "cloud.delete_account": () => {
      signedIn(state);
      return null;
    },
  };
}

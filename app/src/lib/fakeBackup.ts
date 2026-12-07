// The fake daemon's backups (spec 14.2): what an export would hold, from
// the fake crews, at a made-up path, and a backup that opens only with
// `FAKE_PASSPHRASE`. Nothing is sealed, written or restored.

import { encodeBytes } from "./base64";
import type { FakeBotloft, Handlers } from "./fake";
import { type BackupManifest, type BackupScope, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

type BackupMethods = Extract<keyof Handlers, `backup.${string}`>;

/** The passphrase the fake's backups open with. */
export const FAKE_PASSPHRASE = "correct horse";
/** What an exported backup holds, as `backup.chunk` reads it. */
export const FAKE_BACKUP_BYTES = "sealed botloft backup";

function refused(reason: string, message: string): RpcError {
  return new RpcError(RpcErrorCode.validation, message, reason);
}

function manifestOf(fake: FakeBotloft, scope: BackupScope = "full"): BackupManifest {
  return {
    format: 1,
    createdAt: fake.now,
    version: "0.11.0",
    scope,
    crews: [...fake.crews.values()].map((crew) => ({
      name: crew.name,
      bots: [...fake.bots.values()]
        .filter((bot) => bot.crewId === crew.id && bot.archivedAt === null)
        .map((bot) => bot.name),
      workFolder: crew.workFolderChosen ? crew.workFolder : null,
    })),
  };
}

export function backupHandlers(fake: FakeBotloft): Pick<Handlers, BackupMethods> {
  return {
    "backup.export": ({ passphrase, scope }) => {
      if ([...passphrase].length < 8) {
        throw refused("short_passphrase", "the passphrase must have at least 8 characters");
      }
      return {
        path: "C:\\Users\\owner\\AppData\\Local\\Botloft\\exports\\botloft-2026-10-05-1430.botloft",
        size: 1_234_567,
        manifest: manifestOf(fake, scope ?? "full"),
      };
    },
    "backup.stage": ({ path, passphrase }) => {
      // A cloud copy of the account's key opens without one (spec 47.2).
      const withKey = passphrase === undefined && path.includes("cloud-download");
      if (!withKey && passphrase !== FAKE_PASSPHRASE) {
        throw refused("wrong_passphrase", "the passphrase is wrong, or the file is damaged");
      }
      // A copy that came down from the cloud is a light one (spec 14.2); a
      // backup from the owner's Drive holds everything (47.11).
      const light = path.includes("cloud-download") && !path.includes("drive-full");
      return manifestOf(fake, light ? "light" : "full");
    },
    "backup.confirm": () => null,
    "backup.cancel": () => null,
    // The sealed file, in pieces, for an app on another computer (spec 42.7).
    "backup.chunk": ({ offset }) => {
      const bytes = new TextEncoder().encode(FAKE_BACKUP_BYTES);
      return { data: encodeBytes(bytes.subarray(offset)), size: bytes.length };
    },
  };
}

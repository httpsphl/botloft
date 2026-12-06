// Dev only: an account that signs in with Google and two full backups in its
// Drive (spec 47.11), one from this computer and one from another.

import type { FakeBotloft } from "../lib/fake";
import { setFakeGoogleAccount } from "../lib/fakeCloud";
import { addFakeDriveBackup } from "../lib/fakeDrive";

export function seedDrive(fake: FakeBotloft): void {
  const now = Date.now();
  setFakeGoogleAccount(fake, true);
  addFakeDriveBackup(fake, {
    device: "Office laptop",
    size: 5_812_334_592,
    created: now - 3 * 86_400_000,
  });
  addFakeDriveBackup(fake, { here: true, size: 3_456_789_012, created: now - 2 * 3600_000 });
}

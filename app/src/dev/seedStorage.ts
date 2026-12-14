// Dev only: Settings > Disk space as a real install looks (the fake starts
// with those sizes), plus what a restore left behind, two folders of agents
// that no longer exist, and two browsers open, left out of a cleaning.

import type { FakeBotloft } from "../lib/fake";
import { setFakeStorage, setFakeStoragePart } from "../lib/fakeStorage";

const MB = 1024 * 1024;

export function seedStorage(fake: FakeBotloft): void {
  setFakeStoragePart(fake, "restores", 640 * MB);
  setFakeStorage(fake, {
    openBrowsers: 2,
    leftovers: [
      { path: "C:\\Users\\owner\\Botloft\\Old research", bytes: 312 * MB },
      { path: "C:\\Users\\owner\\Botloft\\Bakery site (2)", bytes: 58 * MB },
    ],
  });
}

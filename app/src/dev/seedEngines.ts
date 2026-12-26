// Dev only: the preview's engines with `engines` in the address (spec 30.6):
// Antigravity waits for a sign-in and Codex is not on the computer.

import type { FakeBotloft } from "../lib/fake";
import { engineCheck, engineMissing, setFakeEngines } from "../lib/fakeEngines";

export function seedEngines(fake: FakeBotloft): void {
  setFakeEngines(
    fake,
    ["claude", "agy", "codex"],
    engineCheck("agy", { version: "1.6.3", signedIn: false }),
    engineMissing("codex"),
  );
}

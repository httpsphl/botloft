// Crews folded in the sidebar (spec 15.1): only the name shows, so many
// crews stay readable. The daemon keeps which ones, like the crews' order:
// the app's own storage could lose the last fold when the app or the
// computer stopped at once, and every crew came back open. The folds this
// computer kept by itself before go to the daemon once (`sync.ts`).

import type { CrewId } from "../../lib/protocol.gen";

const LEGACY_KEY = "botloft.collapsedCrews";

/** The crews this computer kept folded before the daemon did; empty when none. */
export function legacyFolds(): CrewId[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Once the daemon has the folds, this computer's old ones are not needed. */
export function forgetLegacyFolds(): void {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Storage off: nothing was kept.
  }
}

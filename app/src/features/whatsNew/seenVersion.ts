// The last version whose news the owner saw on this computer (spec 15.8).

const KEY = "botloft.newsSeen";

export function seenVersion(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function markVersionSeen(version: string): void {
  try {
    localStorage.setItem(KEY, version);
  } catch {
    // Storage off: told again the next time it opens.
  }
}

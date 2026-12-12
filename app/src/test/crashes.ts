// Runs before every test file (vite.config.ts): a part of the screen that
// broke and showed its fallback fails the test, unless the test said it
// expects one. Without this, a drawing error inside a test would be caught
// by a boundary and the test's "is not there" checks would pass anyway.

import { afterEach, expect } from "vitest";
import { onCrash } from "../ui/crash";

let caught: unknown[] = [];
let expected = false;

onCrash((error) => {
  caught.push(error);
});

/** Lets the running test break a part of the screen on purpose. */
export function expectCrash(): void {
  expected = true;
}

/** What the boundaries caught so far in the running test. */
export function crashesSoFar(): readonly unknown[] {
  return caught;
}

/** The check run after each test; exported so a test can prove it fails. */
export function checkCrashes(): void {
  const seen = caught;
  const allowed = expected;
  caught = [];
  expected = false;
  if (seen.length > 0 && !allowed) {
    const first = seen[0];
    const message = first instanceof Error ? `${first.name}: ${first.message}` : String(first);
    expect.fail(
      `A part of the screen broke and showed its fallback (${seen.length}x); first: ${message}. ` +
        "Call expectCrash() in a test that breaks one on purpose.",
    );
  }
}

afterEach(checkCrashes);

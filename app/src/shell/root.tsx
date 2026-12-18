// What main.tsx draws in the window, apart, so a test runs the real thing:
// the app with its last resort around it, and the same screen when the
// app could not even start (spec 15.3).

import { StrictMode } from "react";
import { createRoot, type Root as ReactRoot } from "react-dom/client";
import { App } from "../App";
import { DevBreak } from "../dev/DevBreak";
import type { Connect } from "../features/onboarding/link";
import type { Host } from "../lib/host";
import { tauriHost } from "../lib/tauriHost";
import { reportCrash } from "../ui/crash";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { CrashScreen } from "./CrashScreen";

/** The app; a window that broke still moves, closes, tries again and reloads. */
export function Root({ host, connect }: { host: Host; connect: Connect }) {
  return (
    <StrictMode>
      <ErrorBoundary
        layer="window"
        fallback={({ error, retry }) => (
          <CrashScreen error={error} host={host} retry={retry} connect={connect} />
        )}
      >
        {import.meta.env.DEV && <DevBreak layer="window" />}
        <App host={host} connect={connect} />
      </ErrorBoundary>
    </StrictMode>
  );
}

/** Nothing was drawn yet: the same screen, in place of a blank window, with only Reload. */
export function failedToStart(container: HTMLElement, error: unknown): ReactRoot {
  reportCrash(error, "", "window");
  let host: Host | undefined;
  try {
    host = "__TAURI_INTERNALS__" in window ? tauriHost() : undefined;
  } catch {
    // Without its host, the screen has no buttons for the window.
  }
  const root = createRoot(container);
  root.render(<CrashScreen error={error} host={host} />);
  return root;
}

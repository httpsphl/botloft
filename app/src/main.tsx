import { createRoot } from "react-dom/client";
import packageJson from "../package.json";
import type { Connect } from "./features/onboarding/link";
import { currentLocale } from "./i18n";
import { connect, rpcUrl } from "./lib/client";
import type { Host } from "./lib/host";
import { tauriHost } from "./lib/tauriHost";
import { watchInput } from "./shell/inputModality";
import { prefs } from "./shell/prefs";
import { failedToStart, Root } from "./shell/root";
import { markHidden, watchVisibility } from "./shell/visibility";
import { currentZoom } from "./shell/zoom";
import { watchBackground } from "./ui/background";
import "./index.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("missing #root element");
}

/** The zone this computer is set to, IANA; none when the system has no name for it. */
function ownTimeZone(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
}

async function props(): Promise<{ host: Host; connect: Connect }> {
  if ("__TAURI_INTERNALS__" in window) {
    const client = { name: "botloft-app", version: packageJson.version };
    return {
      host: tauriHost(),
      // Its language, for what the daemon shows on screen (spec 24.7), and
      // the owner's time zone, for the routines the agents make (20.12).
      connect: (port, token) => {
        const zone = ownTimeZone();
        return connect({
          url: rpcUrl(port),
          token,
          client: { ...client, locale: currentLocale(), ...(zone ? { timeZone: zone } : {}) },
        });
      },
    };
  }
  if (import.meta.env.DEV) {
    const { previewProps } = await import("./dev/preview");
    return previewProps(window.location.search);
  }
  throw new Error("Botloft runs inside its desktop app");
}

// The mascot reel (dev/Reel.tsx), a page to record videos from.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("reel")) {
  import("./dev/Reel").then(({ Reel }) => createRoot(root).render(<Reel />));
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("lab")) {
  import("./dev/MascotLab").then(({ MascotLab }) => createRoot(root).render(<MascotLab />));
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("flame")) {
  import("./dev/FlameBench").then(({ FlameBench }) => createRoot(root).render(<FlameBench />));
} else {
  // What fails outside the drawing is kept for a report, with no notice (spec 52.2).
  if ("__TAURI_INTERNALS__" in window) {
    watchBackground();
  }
  props()
    .then(({ host, connect: open }) => {
      // Before the first paint, so the window never flashes at the small size
      // nor moves when the owner asked for less motion.
      host.setZoom(currentZoom()).catch(() => {});
      if (prefs.lessMotion.get()) {
        document.documentElement.dataset.motion = "less";
      }
      watchVisibility();
      watchInput();
      // Opened hidden, the window stays so until the owner opens it.
      host.openedAs().then(
        (opened) =>
          (opened === "signIn" || opened === "hidden") && !document.hasFocus() && markHidden(true),
        () => {},
      );
      createRoot(root).render(<Root host={host} connect={open} />);
    })
    .catch((error: unknown) => failedToStart(root, error));
}

// The window people install Botloft with (spec 15.7).

export const setup = {
  tagline: "Always-on agents that work together for you.",
  install: "Install",
  update: "Update",
  forYou: "Installs just for you, without asking for an administrator.",
  older: (installed: string, version: string) => `You have ${installed}. This is ${version}.`,
  same: "Botloft is already installed.",
  newer: (installed: string) => `You already have a newer version (${installed}).`,
  open: "Open Botloft",
  reinstall: "Install again",
  appOpen: "Botloft is open and closes to install. Your agents keep working.",
  installing: "Installing Botloft…",
  installingLine: "This takes a few seconds.",
  progress: "Installing",
  done: "All set.",
  opening: "Opening Botloft…",
  openFailed: "Botloft is installed. Open it from the Start menu.",
  failed: "Botloft didn't install.",
  failedLine: "Try again, or use the classic installer.",
  retry: "Try again",
  classic: "Use the classic installer",
  folder: (path: string) => `Folder: ${path}`,
  version: (version: string) => `Version: ${version}`,
  exitCode: (code: number) => `Exit code: ${code}`,
  /** The window broke while drawn (spec 15.7). */
  crash: {
    title: "Something went wrong",
    body: "This window stopped. Reload it, or close it and open it again.",
    /** While the installer still runs behind it. */
    installing:
      "Botloft is still installing. Wait for it to finish: the buttons show up here then.",
    reload: "Reload",
  },
};

// What the app needs from the native shell (spec 15.2): the daemon's
// status, installing and restarting it, the owner token, Explorer and the
// window. The Tauri implementation lives in `tauriHost.ts`; tests pass a
// fake.

import type { AgentKind } from "./protocol.gen";

export type DaemonStatus =
  | {
      state: "running";
      port: number;
      version: string;
      protocol: number;
      /** Older than the daemon this app ships; installing replaces it. */
      outdated: boolean;
    }
  /** Nothing listens on the port. `home` is the daemon's data folder. */
  | { state: "stopped"; port: number; home: string }
  /** Something that is not botloftd holds the port. */
  | { state: "foreign"; port: number };

/** A newer Botloft, ready to download and install (spec 15.5). */
/**
 * How the app opened its window: in front, or hidden by Windows at sign-in.
 * When its page dies the app opens again by itself (spec 15.2), and a window
 * that was hidden, or behind another program's, must stay so.
 */
export type OpenedAs = "front" | "signIn" | "hidden" | "behind";

export interface AppUpdate {
  version: string;
  /** Release notes, if the release has any. */
  notes: string | null;
  /** What it brings, in every language, as the feed says it (spec 15.8). */
  news: unknown;
  /**
   * Downloads and installs the update. Botloft closes, the installer runs
   * and opens it again, so this only returns if something fails.
   * `progress` gets the downloaded fraction, or null while the size is
   * unknown.
   */
  install(progress: (fraction: number | null) => void): Promise<void>;
}

/** What the icon near the clock shows (spec 15.1). */
export interface TrayView {
  /** The tooltip: Botloft and what the bots are doing. */
  tooltip: string;
  /** The first line of the menu, which cannot be clicked. */
  status: string;
  /** Something waits for the owner: the icon gets a dot. */
  attention: boolean;
  open: string;
  pause: string;
  quit: string;
}

export interface TrayActions {
  open(): void;
  pause(): void;
  quit(): void;
}

export interface AppWindow {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  hide(): Promise<void>;
  /** Shows the window, restored and in front. */
  show(): Promise<void>;
  /** Ends the app, whatever `onCloseRequested` would do. */
  quit(): Promise<void>;
  /** Whether the window is on screen and has the focus. */
  inFront(): boolean;
  /**
   * Runs `before` when the window is about to close (the close button,
   * Alt+F4, the taskbar). Unless it answers "stay", the window closes once
   * it settles. Returns the unsubscribe function.
   */
  onCloseRequested(before: () => Promise<"close" | "stay">): Promise<() => void>;
  /**
   * Botloft was opened again while it ran (the Start menu, a notification):
   * the window already came forward. Returns the unsubscribe function.
   */
  onReopened(listener: () => void): Promise<() => void>;
  isMaximized(): Promise<boolean>;
  /** Called when the window is resized; returns the unsubscribe function. */
  onResized(listener: () => void): Promise<() => void>;
  /** Marks the taskbar icon while something waits for the owner. */
  setAttention(on: boolean): Promise<void>;
}

export interface Host {
  daemonStatus(): Promise<DaemonStatus>;
  /**
   * Installs the daemon this app ships as a scheduled task that starts at
   * logon, starts it and waits for it to answer (spec 14). Replaces an
   * older daemon; leaves the same version running.
   */
  installDaemon(): Promise<DaemonStatus>;
  /** Stops the daemon and starts it again from its scheduled task. */
  restartDaemon(): Promise<DaemonStatus>;
  /**
   * Stops the daemon until the app opens again, or until the next sign-in
   * when it starts with Windows (spec 14).
   */
  stopDaemon(): Promise<void>;
  /** Opens the app when the owner signs in to Windows, or stops doing so. */
  setOpenAtSignIn(on: boolean): Promise<void>;
  /** How the app opened its window. */
  openedAs(): Promise<OpenedAs>;
  /** A Windows notification; `sound` plays the Windows notification sound. */
  notify(notice: { title: string; body: string; sound: boolean }): Promise<void>;
  /** Shows the icon near the clock, or updates it. */
  showTray(view: TrayView, actions: TrayActions): Promise<void>;
  hideTray(): Promise<void>;
  /**
   * Installs an engine with its official installer, in its own window, and
   * waits for it to end. Resolves whether it finished.
   */
  installEngine(engine: AgentKind): Promise<boolean>;
  /**
   * Opens an engine's own sign-in in a window and waits for it to end.
   * `path` is its program, as the daemon found it. Resolves whether it
   * signed in.
   */
  signInToEngine(engine: AgentKind, path: string): Promise<boolean>;
  /** Runs an engine's own update the same way. */
  updateEngine(engine: AgentKind, path: string): Promise<boolean>;
  /** Draws the whole window at `factor` times its size (1 = 100%). */
  setZoom(factor: number): Promise<void>;
  /** The app's version, or null in a build that is no release. */
  appVersion: string | null;
  /** A newer version of the app, or null when this one is the latest. */
  checkForUpdate(): Promise<AppUpdate | null>;
  readOwnerToken(): Promise<string>;
  /** Opens a folder in Explorer. */
  openPath(path: string): Promise<void>;
  /** Opens a document or media file with the program Windows uses for it. */
  openFile(path: string): Promise<void>;
  /** Shows a file in its folder, selected. */
  revealFile(path: string): Promise<void>;
  /**
   * Saves a copy of a file where the owner picks with the system's Save
   * dialog. Resolves false if they cancel.
   */
  saveFileAs(path: string): Promise<boolean>;
  /**
   * Asks the owner for a folder with Windows' folder picker, starting at
   * `start` if given. Resolves null if they cancel.
   */
  pickFolder(title: string, start?: string): Promise<string | null>;
  /**
   * Asks the owner for one file with the system's Open dialog, showing
   * files with `extensions` under `kind`. Resolves null if they cancel.
   */
  pickFile(title: string, kind: string, extensions: string[]): Promise<string | null>;
  /** Opens an http(s) link in the default browser. */
  openUrl(url: string): Promise<void>;
  window: AppWindow;
  transfers: HostTransfers;
  tunnel: HostTunnel;
}

/** How the app opens its own SSH tunnel to Botloft on a server (spec 42.6). */
export interface TunnelSpec {
  /** The server's address. */
  host: string;
  /** sshd's port there. */
  port: number;
  /** The user sshd lets in, only to reach Botloft. */
  user: string;
  /** The server's host key, the only one accepted. */
  hostKey: string;
  /** This computer's private key, in OpenSSH's format. */
  key: string;
  /** Botloft's port on the server. */
  remotePort: number;
  /** The port wanted on this computer; another if it is taken. */
  localPort: number;
}

/**
 * The app's own SSH tunnel to Botloft on a server (spec 42.6): OpenSSH's
 * `ssh`, which the app starts and stops.
 */
export interface HostTunnel {
  /**
   * Opens the tunnel, or finds it open, and resolves the port on this
   * computer. Rejects with `reason: what ssh said` (`tunnelProblem`).
   */
  open(spec: TunnelSpec): Promise<number>;
  close(): Promise<void>;
}

/** A file the owner picked to send, known to the page only by an id. */
export interface PickedFile {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
}

/**
 * Files in pieces to and from Botloft on another computer (spec 42.7). The
 * page never names a path on this computer: a download goes where the owner
 * picks, or into the app's temporary folder to be opened, and an upload
 * reads only the file the owner picked.
 */
export interface HostTransfers {
  /** A download called `name` where the owner picks in the Save dialog; null if they cancel. */
  save(name: string): Promise<string | null>;
  /** A download into the app's temporary folder, to open when done. */
  temp(name: string): Promise<string>;
  /** Adds a piece, base64, to a download. */
  write(id: string, data: string): Promise<void>;
  /**
   * Ends a download: kept, and opened with the program the system uses for
   * it when it is a temporary one and `open`; without `keep`, thrown away.
   */
  end(id: string, done: { keep: boolean; open: boolean }): Promise<void>;
  /** Asks the owner for one file to send, with `extensions` under `kind`; null if they cancel. */
  pick(title: string, kind: string, extensions: string[]): Promise<PickedFile | null>;
  /** Up to `length` bytes of a picked file from `offset`, base64. */
  read(id: string, offset: number, length: number): Promise<string>;
}

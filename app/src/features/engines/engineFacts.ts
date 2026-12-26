// What the app knows of each engine by itself (spec 30.6): its maker's own
// guide, the commands for a computer where the app cannot open a window, and
// what a check of it means.

import type { AgentCheck, AgentKind } from "../../lib/protocol.gen";

/** In the order the app shows them. */
export const ENGINES: readonly AgentKind[] = ["claude", "agy", "codex"];

/** Each one's official page on installing it by hand. */
export const GUIDES: Record<AgentKind, string> = {
  claude: "https://code.claude.com/docs/en/setup",
  agy: "https://antigravity.google/docs/getting-started/?tab=cli",
  codex: "https://learn.chatgpt.com/docs/codex/cli",
};

/** The official installers for Linux, as `app/src-tauri/src/engines.rs` runs them. */
const INSTALLERS: Record<AgentKind, { url: string; shell: string }> = {
  claude: { url: "https://claude.ai/install.sh", shell: "bash" },
  agy: { url: "https://antigravity.google/cli/install.sh", shell: "bash" },
  codex: { url: "https://chatgpt.com/codex/install.sh", shell: "sh" },
};

const SIGN_IN: Record<AgentKind, string> = {
  claude: "claude auth login",
  agy: "agy login",
  codex: "codex login",
};

/** On a server the agents are a user of their own (spec 42.5). */
const AS_THE_AGENTS = "sudo -u botloft-agents -i ";

/** The command that installs an engine on a server. */
export function installCommand(engine: AgentKind): string {
  const { url, shell } = INSTALLERS[engine];
  return `curl -fsSL ${url} | ${AS_THE_AGENTS}${shell}`;
}

/** The command that updates one on a server. */
export function updateCommand(engine: AgentKind): string {
  return `${AS_THE_AGENTS}${engine} update`;
}

/** The command that signs the agents in where Botloft runs. */
export function signInCommand(engine: AgentKind, onServer: boolean): string {
  return `${onServer ? AS_THE_AGENTS : ""}${SIGN_IN[engine]}`;
}

/** Where an engine stands on this computer. */
export type Stage =
  | "looking"
  | "missing"
  | "broken"
  | "old"
  | "signedOut"
  /** There; whether someone is signed in was not said, or not asked. */
  | "found"
  | "ready";

/**
 * What `check` means. `used`: it is on or agents run on it; one nobody uses
 * is looked for and never run, so it has no version to show.
 */
export function stageOf(check: AgentCheck | undefined, used: boolean): Stage {
  if (!check) {
    return "looking";
  }
  if (check.needs) {
    return "old";
  }
  if (check.path === null) {
    // `null` until the first look ends; an older Botloft never says why.
    return check.error === null ? "looking" : "missing";
  }
  if (check.version === null) {
    return used ? "broken" : "found";
  }
  if (check.signedIn === false) {
    return "signedOut";
  }
  return check.signedIn ? "ready" : "found";
}

/** Whether agents cannot run on it until the owner does something. */
export function needsHelp(stage: Stage): boolean {
  return stage === "missing" || stage === "broken" || stage === "old" || stage === "signedOut";
}

/** "codex-cli 0.179.0" as the number alone. */
export function shortVersion(version: string): string {
  return version.match(/\d[\w.-]*/)?.[0] ?? version;
}

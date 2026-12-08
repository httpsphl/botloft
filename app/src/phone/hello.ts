// The handshake (spec 28.3). Before it asks for everything, the phone says
// what this page can use and whether its PIN is on; the computer answers with
// its version and what it can do. That answer comes before the `snapshot`
// the phone asks next, so a `snapshot` with none before it is a computer
// older than the handshake: it can do none of what the page knows.

import type { FromPhone, ToPhone } from "../lib/protocol.gen";

/** What this page can use beyond the first version; each slice adds its own. */
export const PAGE_CAPS: readonly string[] = [
  // The files of a conversation: `file.get`, and the items that carry them (28.14).
  "files",
  // A tool call's input and output on request: `tool.detail` (28.12).
  "tools",
  // The agent's list of steps: the `turn` item and `todos` (45.2).
  "todos",
  // Stopping the agent: `stop` (9.2).
  "stop",
  // Reactions and replies: `react`, `reaction` and `send.replyTo` (8.9, 9.3).
  "reactions",
  // An agent's conversations (40): `conversations`, `conversation` and
  // `conversation.*`, and `conversationId` on what names one.
  "conversations",
  // An agent's settings: `agent`, `agent.set` and `paused` on its line (28.16).
  "control",
  // The owner's routines: `routines`, `routine`, `routine.gone`,
  // `routine.detail` and `routine.set`; any listed one runs (28.17).
  "routines",
  // How much of each plan is used, on the Home: `usage` in `home` (28.15).
  "usage",
  // Searching the chats: `search`, `found` and `until` on `history` (28.18).
  "search",
  // What a phone with its PIN on may do more: `hello.powers`, and `always`
  // and `once` on `approval.answer` (28.5).
  "powers",
  // Making an agent and a routine with those powers: `agent.create`,
  // `routine.create` and `botId` on `chat.acted` (28.19).
  "create",
];

/**
 * What the computer said it is: `old` when it said nothing, `null` until it
 * answers. `powers`: this phone may use what a PIN allows (spec 28.5).
 */
export type ComputerApp = { version: string; caps: string[]; powers?: boolean } | "old" | null;

export interface HelloPart {
  computerApp: ComputerApp;
}

export const noHello: HelloPart = { computerApp: null };

/** Whether the computer can do `cap` (only a page that asks for it ever checks). */
export function can(state: HelloPart, cap: string): boolean {
  const app = state.computerApp;
  return app !== null && app !== "old" && app.caps.includes(cap);
}

/** The computer is older than this page: some of the page waits for an update there. */
export function behind(state: HelloPart): boolean {
  const app = state.computerApp;
  return app === "old" || (app !== null && PAGE_CAPS.some((cap) => !app.caps.includes(cap)));
}

export class Handshake {
  constructor(
    private readonly get: () => HelloPart,
    private readonly set: (change: Partial<HelloPart>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly pinOn: () => Promise<boolean> = async () => false,
  ) {}

  /** Says hello. `again`: the computer is asked anew, and what it said before is forgotten. */
  async say(again: boolean): Promise<void> {
    if (again) {
      this.set({ computerApp: null });
    }
    await this.send({ t: "hello", caps: [...PAGE_CAPS], pin: await this.pinOn() });
  }

  handle(message: ToPhone): boolean {
    if (message.t === "hello") {
      this.set({
        computerApp: {
          version: message.version,
          caps: message.caps,
          ...(message.powers ? { powers: true } : {}),
        },
      });
      return true;
    }
    if (message.t === "snapshot" && this.get().computerApp === null) {
      this.set({ computerApp: "old" });
    }
    // The snapshot itself is the cards' to read.
    return false;
  }
}

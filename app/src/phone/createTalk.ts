// Making an agent or a routine from the phone (spec 28.19): the message
// that asks for it. The computer answers `chat.acted`, with the new agent's
// id for an agent.

import type { FromPhone, PhoneNewAgent, PhoneNewRoutine } from "../lib/protocol.gen";

/** What the owner asks to make. */
export type Creation =
  | ({ kind: "agent" } & Omit<PhoneNewAgent, "clientId">)
  | ({ kind: "routine" } & Omit<PhoneNewRoutine, "clientId">);

/** The message that makes `what`, under `clientId`. */
export function creationMessage(what: Creation, clientId: string): FromPhone {
  if (what.kind === "agent") {
    const { kind: _, ...agent } = what;
    return { t: "agent.create", clientId, ...agent };
  }
  const { kind: _, ...routine } = what;
  return { t: "routine.create", clientId, ...routine };
}

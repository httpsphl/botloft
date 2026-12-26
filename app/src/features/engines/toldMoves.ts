// The engines the owner already knows what it means to move an agent to
// (spec 30.5): the chat asks the first time, on this computer.

import type { AgentKind } from "../../lib/protocol.gen";

const KEY = "botloft.engineMoves";

function told(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((each) => typeof each === "string") : [];
  } catch {
    return [];
  }
}

export const wasTold = (engine: AgentKind): boolean => told().includes(engine);

export function markTold(engine: AgentKind): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...told(), engine])]));
  } catch {
    // Storage off: asked again the next time.
  }
}

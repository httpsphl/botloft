// The engines an agent may run on (spec 30), for who makes or changes one.

import type { AgentKind } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";

const KINDS: readonly string[] = ["claude", "agy", "codex"] satisfies AgentKind[];

/** The engine a request names (`runs_on`), when it names one. */
export function engineNamed(value: unknown): AgentKind | undefined {
  return typeof value === "string" && KINDS.includes(value) ? (value as AgentKind) : undefined;
}

/** Stable, for a selector: a new array each time would render in a loop. */
const CLAUDE_ONLY: AgentKind[] = ["claude"];

/** The ones the owner has switched on. */
export function useEngines(): AgentKind[] {
  return useApp((state) => state.system?.enabledAgents ?? CLAUDE_ONLY);
}

/** Where a new agent runs when nobody chose: the owner's setting, if it is on. */
export function useNewAgentEngine(): AgentKind {
  const engines = useEngines();
  const preferred = useApp((state) => state.settings?.defaultAgent ?? "claude");
  return engines.includes(preferred) ? preferred : (engines[0] ?? "claude");
}

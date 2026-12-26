// What was found of an engine, and which engines the agents run on.

import type { AgentCheck, AgentKind, Bot, SystemStatus } from "../../lib/protocol.gen";
import { type AppState, makerBot } from "../../store/app";
import { useApp } from "../../store/context";
import { type Stage, stageOf } from "./engineFacts";

/** The owner's agents on `engine`; the Maker is Botloft's own. */
export function agentsOn(state: AppState, engine: AgentKind): Bot[] {
  const maker = makerBot(state)?.id;
  return Object.values(state.bots).filter(
    (bot) => bot.agent === engine && bot.archivedAt === null && bot.id !== maker,
  );
}

/**
 * What `system` says of `engine`. A Botloft older than the app lists only
 * the others: Claude Code's own fields say the same of it.
 */
export function checkOf(system: SystemStatus | null, engine: AgentKind): AgentCheck | undefined {
  const check = system?.agentChecks.find((each) => each.agent === engine);
  if (check || engine !== "claude" || !system) {
    return check;
  }
  return {
    agent: "claude",
    version: system.claudeVersion,
    path: system.claudePath,
    updatable: false,
    needs: null,
    signedIn: system.claudeSignedIn,
    error: system.runtimeError,
  };
}

export function useEngineCheck(engine: AgentKind): {
  check: AgentCheck | undefined;
  stage: Stage;
} {
  const system = useApp((state) => state.system);
  const used = useApp(
    (state) =>
      state.system?.enabledAgents.includes(engine) === true || agentsOn(state, engine).length > 0,
  );
  const check = checkOf(system, engine);
  return { check, stage: stageOf(check, used) };
}

// The engines of the fake Botloft (spec 30.6): Claude Code is on and ready,
// the other two are off and not on this computer, until a test says more.

import type { FakeBotloft } from "./fake";
import type { AgentCheck, AgentKind, EnginesOn } from "./protocol.gen";

const ALL: readonly AgentKind[] = ["claude", "agy", "codex"];

/** An engine that is ready, but for `changes`. */
export function engineCheck(agent: AgentKind, changes: Partial<AgentCheck> = {}): AgentCheck {
  return {
    agent,
    version: "1.0.0",
    path: `C:\\Users\\owner\\${agent}\\${agent}.exe`,
    updatable: false,
    needs: null,
    signedIn: true,
    error: null,
    ...changes,
  };
}

/** One that is not on the computer. */
export function engineMissing(agent: AgentKind): AgentCheck {
  return engineCheck(agent, {
    version: null,
    path: null,
    signedIn: null,
    error: `${agent} was not found`,
  });
}

export function fakeEngineChecks(): AgentCheck[] {
  return [
    engineCheck("claude", {
      version: "2.1.284",
      path: "C:\\Users\\owner\\.local\\bin\\claude.exe",
    }),
    engineMissing("agy"),
    engineMissing("codex"),
  ];
}

/** The settings with only these engines on. */
export function enginesOn(...kinds: AgentKind[]): EnginesOn {
  return {
    claude: kinds.includes("claude"),
    agy: kinds.includes("agy"),
    codex: kinds.includes("codex"),
  };
}

/** The engines `on` lists, in the order the app shows them. */
export function enginesOf(on: EnginesOn): AgentKind[] {
  return ALL.filter((kind) => on[kind]);
}

/** Puts these engines on, ready unless `checks` says otherwise. */
export function setFakeEngines(
  fake: FakeBotloft,
  kinds: AgentKind[],
  ...checks: AgentCheck[]
): void {
  fake.settings = { ...fake.settings, engines: enginesOn(...kinds) };
  fake.system = {
    ...fake.system,
    enabledAgents: kinds,
    agentChecks: fakeEngineChecks().map(
      (have) =>
        checks.find((check) => check.agent === have.agent) ??
        (kinds.includes(have.agent) && have.path === null ? engineCheck(have.agent) : have),
    ),
  };
}

/** Changes what was found of one engine. */
export function changeFakeEngine(
  fake: FakeBotloft,
  agent: AgentKind,
  changes: Partial<AgentCheck>,
): void {
  fake.system = {
    ...fake.system,
    agentChecks: fake.system.agentChecks.map((have) =>
      have.agent === agent ? { ...have, ...changes } : have,
    ),
  };
}

/** `agents.setPath`: the program is there, or looked for again. */
export function fakeEnginePath(fake: FakeBotloft, agent: AgentKind, path: string): AgentCheck {
  // One the owner points at is theirs to update.
  const check = path === "" ? engineMissing(agent) : engineCheck(agent, { path });
  changeFakeEngine(fake, agent, check);
  return check;
}

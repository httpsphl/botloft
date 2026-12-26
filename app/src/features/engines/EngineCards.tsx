// The engines, each with its own switch (spec 30.6): in Settings > Agents
// and on the first screen. At least one stays on, and turning off one that
// agents run on asks what happens to them.

import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { useApi, useApp, useAppStore } from "../../store/context";
import { useDaemonSettings } from "../account/useDaemonSettings";
import { useEngines } from "../bots/useEngines";
import { EngineCard } from "./EngineCard";
import { EngineOff } from "./EngineOff";
import { stageOf } from "./engineFacts";
import { agentsOn } from "./useEngineCheck";

const ENGINES: readonly AgentKind[] = ["claude", "agy", "codex"];

/** How often, and for how long, to ask again while an engine did not say all. */
const ASK_EVERY_MS = 1500;
const ASK_TIMES = 10;

/**
 * Botloft asks each engine who is signed in on the side, and the status has
 * no notification: while something is still unknown, it is read again.
 */
function useAnswers(): void {
  const api = useApi();
  const putSystem = useApp((state) => state.putSystem);
  const waiting = useApp((state) =>
    (state.system?.agentChecks ?? []).some(
      (check) =>
        state.system?.enabledAgents.includes(check.agent) &&
        (stageOf(check, true) === "looking" ||
          (check.version !== null && !check.needs && check.signedIn === null)),
    ),
  );
  useEffect(() => {
    if (!waiting) {
      return;
    }
    let left = ASK_TIMES;
    const timer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
      }
      // Offline: the next one tries again.
      api.call("system.status").then(putSystem, () => {});
    }, ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [waiting, api, putSystem]);
}

export function EngineCards() {
  const t = useT();
  const { settings, change } = useDaemonSettings();
  const enabled = useEngines();
  const store = useAppStore();
  const [leaving, setLeaving] = useState<AgentKind | null>(null);
  useAnswers();

  const engines = settings?.engines;
  // The switches move at once; what is on is Botloft's word a moment later.
  const isOn = (engine: AgentKind) => engines?.[engine] ?? enabled.includes(engine);
  const on = ENGINES.filter(isOn);
  const set = (engine: AgentKind, value: boolean) =>
    engines && change({ engines: { ...engines, [engine]: value } });

  const flip = (engine: AgentKind, value: boolean) => {
    if (!value && agentsOn(store.getState(), engine).length > 0) {
      setLeaving(engine);
    } else {
      set(engine, value);
    }
  };

  return (
    <>
      <ul
        aria-label={t.engines.title}
        className="m-0 flex list-none flex-col divide-y divide-line p-0"
      >
        {ENGINES.map((engine) => (
          <EngineCard
            key={engine}
            engine={engine}
            on={isOn(engine)}
            last={on.length === 1 && isOn(engine)}
            onSwitch={engines ? (value) => flip(engine, value) : null}
          />
        ))}
      </ul>
      {leaving && (
        <EngineOff
          engine={leaving}
          others={on.filter((engine) => engine !== leaving)}
          onOff={() => set(leaving, false)}
          onClose={() => setLeaving(null)}
        />
      )}
    </>
  );
}

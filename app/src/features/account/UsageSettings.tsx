// Settings, "Usage and costs" (spec 8.13, 15.1): how much of the plan of
// each engine in use is gone, read when this opens, and what the agents
// cost. The account menu's Usage opens it.

import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { useAppStore } from "../../store/context";
import { needsHelp } from "../engines/engineFacts";
import { useEngineCheck, useEnginesInUse } from "../engines/useEngineCheck";
import { AgentCosts } from "./AgentCosts";
import { Plan, PlanTitle } from "./PlanUsage";
import { Section } from "./settingsParts";
import { usePlans } from "./usePlans";

export function UsageSettings() {
  const u = useT().account.usage;
  const engines = useEnginesInUse();
  const { entries, reading } = usePlans();
  // Claude alone needs no title.
  const named = engines.some((engine) => engine !== "claude");
  return (
    <>
      <Section title={u.title}>
        <div className="flex flex-col gap-6 text-sm">
          <p className="text-ink-soft leading-relaxed">{u.intro}</p>
          {engines.map((engine) => {
            const entry = entries.find((each) => each.agent === engine);
            return entry ? (
              <Plan key={engine} entry={entry} named={named} />
            ) : (
              <NoPlan key={engine} engine={engine} named={named} reading={reading} />
            );
          })}
        </div>
      </Section>
      <AgentCosts />
    </>
  );
}

/** Nothing to measure yet: why, and where to put that right. */
function NoPlan({
  engine,
  named,
  reading,
}: {
  engine: AgentKind;
  named: boolean;
  reading: boolean;
}) {
  const t = useT();
  const u = t.account.usage;
  const store = useAppStore();
  const { stage } = useEngineCheck(engine);
  const name = t.bots.dialog.agent.engine[engine];
  const why = engine === "claude" ? u.empty : u.silent(name);
  return (
    <section className="flex flex-col items-start gap-1.5">
      {named && <PlanTitle engine={engine} plan={null} />}
      {needsHelp(stage) ? (
        <>
          <p className="text-muted">{t.engines.off.notReady(name)}</p>
          <button
            type="button"
            onClick={() => store.getState().openSettingsPart("agents")}
            className="font-medium text-accent-text text-xs hover:underline"
          >
            {u.setUp}
          </button>
        </>
      ) : (
        <p className="text-muted">{reading ? u.reading : why}</p>
      )}
    </section>
  );
}

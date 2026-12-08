// Settings, "Usage and costs" (spec 8.1, 15.1): how much of each plan the
// agents have used, from what the engines report while they work, and what
// the agents cost. The account menu's Usage opens it.

import { useT } from "../../i18n";
import type { AgentUsage } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { AgentCosts } from "./AgentCosts";
import { PlanUsage } from "./PlanUsage";
import { Section } from "./settingsParts";

export function UsageSettings() {
  const u = useT().account.usage;
  const claude = useApp((state) => state.system?.usage ?? null);
  const others = useApp((state) => state.system?.agentUsage ?? NO_USAGE);
  const shown = [
    ...(claude === null ? [] : [{ agent: "claude" as const, plan: null, usage: claude }]),
    ...others,
  ].filter((entry) => entry.usage.windows.length > 0);

  return (
    <>
      <Section title={u.title}>
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-ink-soft leading-relaxed">{u.intro}</p>
          {shown.length === 0 ? (
            <p className="text-muted">{u.empty}</p>
          ) : (
            <PlanUsage entries={shown} named={others.length > 0} />
          )}
        </div>
      </Section>
      <AgentCosts />
    </>
  );
}

const NO_USAGE: AgentUsage[] = [];

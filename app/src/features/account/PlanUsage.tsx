// How much of each plan the agents used (spec 8.13): a block per engine,
// with a word when the limit is reached and each window as a bar. Settings
// > Usage shows it, and so does the phone's Home (28.15).

import { useT } from "../../i18n";
import { fromNow } from "../../lib/format";
import type { AgentKind, AgentUsage, UsageWindow } from "../../lib/protocol.gen";
import { windowKey, windowName } from "../../lib/usageWindows";
import { Callout } from "../../ui/Callout";
import { EngineLogo } from "../engines/EngineLogo";

/** Claude's plan first, then the other engines'; `named` heads each one with its engine. */
export function PlanUsage({ entries, named }: { entries: AgentUsage[]; named: boolean }) {
  return entries.map((entry) => <Plan key={entry.agent} entry={entry} named={named} />);
}

/** Whose plan it is, with the engine's logo. */
export function PlanTitle({ engine, plan }: { engine: AgentKind; plan: string | null }) {
  const t = useT();
  return (
    <h4 className="flex items-center gap-2 font-medium">
      <EngineLogo engine={engine} size={16} />
      {t.bots.dialog.agent.engine[engine]}
      {plan !== null && (
        <span className="font-normal text-muted text-xs">{t.account.usage.plan(plan)}</span>
      )}
    </h4>
  );
}

/** The plan of one engine. */
export function Plan({ entry, named }: { entry: AgentUsage; named: boolean }) {
  const t = useT();
  const u = t.account.usage;
  const names = t.bots.dialog.agent.engine;
  // Past the plan's limit with paid extra usage, the agents keep working.
  const extra = entry.usage.extraUsage;
  const limited =
    !extra && entry.usage.status !== "allowed" && entry.usage.status !== "allowed_warning";
  return (
    <section className="flex flex-col gap-4">
      {named && <PlanTitle engine={entry.agent} plan={entry.plan} />}
      {extra && <Callout title={u.extraUsage} />}
      {limited && (
        <Callout
          tone="warn"
          title={entry.agent === "claude" ? u.limited : u.limitedAgent(names[entry.agent])}
        />
      )}
      <ul className="flex flex-col gap-4">
        {entry.usage.windows.map((window) => (
          <UsageBar key={windowKey(window)} window={window} />
        ))}
      </ul>
      <p className="text-muted text-xs">
        {entry.agent !== "claude"
          ? u.updated(fromNow(entry.usage.observedAt))
          : entry.usage.fromAccount
            ? u.fromAccount(fromNow(entry.usage.observedAt))
            : u.fromAgents(fromNow(entry.usage.observedAt))}
      </p>
    </section>
  );
}

function UsageBar({ window }: { window: UsageWindow }) {
  const u = useT().account.usage;
  const percent = Math.round(Math.min(1, Math.max(0, window.utilization)) * 100);
  const name = windowName(window, u);
  const tone = percent >= 90 ? "bg-danger" : percent >= 70 ? "bg-warn" : "bg-work";
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{name}</span>
        <span className="text-ink-soft">{u.used(percent)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-sunken"
      >
        <div
          className={`h-full origin-left animate-grow rounded-full ${tone}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {window.resetsAt !== null && (
        <span className="text-muted text-xs">{u.resets(fromNow(window.resetsAt))}</span>
      )}
    </li>
  );
}

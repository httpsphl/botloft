// One engine (spec 30.6): its logo and name, what Botloft found of it on the
// computer, the switch, and the help it needs to work.

import { CircleCheck, CircleX, LoaderCircle, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { Switch } from "../../ui/Switch";
import { EngineLogo } from "./EngineLogo";
import { EngineMore } from "./EngineMore";
import { EngineSetup, useElsewhere } from "./EngineSetup";
import { UpdatesFailure } from "./EngineUpdates";
import { type Stage, shortVersion } from "./engineFacts";
import { useEngineCheck } from "./useEngineCheck";

/** Still in testing (spec 30): not every part was seen with the real thing. */
const TRIAL: ReadonlySet<AgentKind> = new Set(["agy", "codex"]);

interface Props {
  engine: AgentKind;
  on: boolean;
  /** The only one on: it cannot be turned off. */
  last: boolean;
  /** None while the settings are not here yet. */
  onSwitch: ((on: boolean) => void) | null;
}

export function EngineCard({ engine, on, last, onSwitch }: Props) {
  const t = useT();
  const e = t.engines;
  const id = useId();
  const { check, stage } = useEngineCheck(engine);
  const name = t.bots.dialog.agent.engine[engine];
  return (
    <li className="flex items-start gap-3 p-3.5" aria-label={name}>
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-panel">
        <EngineLogo engine={engine} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span id={`${id}-name`} className="font-semibold text-sm">
                {name}
              </span>
              <span className="text-muted text-xs">{e.maker[engine]}</span>
              {TRIAL.has(engine) && <Badge tone="quiet">{e.trial}</Badge>}
            </p>
            <StageLine
              id={`${id}-stage`}
              stage={stage}
              on={on}
              version={check?.version ?? null}
              needs={check?.needs ?? null}
            />
          </div>
          <Switch
            checked={on}
            disabled={onSwitch === null || (on && last)}
            labelledBy={`${id}-name`}
            describedBy={`${id}-stage`}
            onChange={(next) => onSwitch?.(next)}
            className="mt-0.5"
          />
        </div>
        {on && last && <p className="mt-0.5 text-muted text-xs">{e.lastOne}</p>}
        {on && engine === "codex" && <p className="mt-0.5 text-muted text-xs">{e.codexReads}</p>}
        {on && <EngineSetup engine={engine} check={check} stage={stage} />}
        {on && check && <UpdatesFailure check={check} />}
        {on && check && <EngineMore check={check} />}
      </div>
    </li>
  );
}

const MARKS: Record<Stage, { icon: typeof CircleCheck; tone: string }> = {
  looking: { icon: LoaderCircle, tone: "text-muted" },
  missing: { icon: CircleX, tone: "text-danger" },
  broken: { icon: CircleX, tone: "text-danger" },
  old: { icon: TriangleAlert, tone: "text-warn" },
  signedOut: { icon: TriangleAlert, tone: "text-warn" },
  found: { icon: CircleCheck, tone: "text-ok" },
  ready: { icon: CircleCheck, tone: "text-ok" },
};

/** What was found, in one line; quiet for an engine that is off. */
function StageLine({
  id,
  stage,
  on,
  version,
  needs,
}: {
  id: string;
  stage: Stage;
  on: boolean;
  version: string | null;
  needs: string | null;
}) {
  const s = useT().engines.stage;
  const { elsewhere } = useElsewhere();
  const number = version === null ? "" : shortVersion(version);
  const text = {
    looking: s.looking,
    missing: elsewhere ? s.missingThere : s.missing,
    broken: s.broken,
    old: s.old(number, needs ?? ""),
    signedOut: s.signedOut(number),
    found: version === null ? s.found : s.foundVersion(number),
    ready: s.ready(number),
  }[stage];
  const { icon: Icon, tone } = MARKS[stage];
  return (
    <p id={id} data-stage={stage} className="mt-0.5 flex items-start gap-1.5 text-ink-soft text-sm">
      <Icon
        aria-hidden
        size={14}
        className={`mt-[3px] shrink-0 ${on ? tone : "text-muted"} ${stage === "looking" ? "animate-spin" : ""}`}
      />
      {text}
    </p>
  );
}

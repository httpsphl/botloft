// An agent's settings from its chat (spec 28.16): pause or resume it, its
// mode with the PIN's powers (28.5), and the engine, model and effort it
// runs on, with the same words as the computer's pickers.

import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useT } from "../i18n";
import type { BotModel, PhoneAgent } from "../lib/protocol.gen";
import { type AgentChange, afterChange } from "./agentTalk";
import { EffortSection } from "./EffortSection";
import { EngineMove } from "./EngineMove";
import { ModeChoices } from "./ModeChoices";
import { ModelSection, type PickedModel } from "./ModelSection";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { Sheet } from "./shell/Sheet";
import { Skeleton } from "./shell/Skeleton";

/** The groups of the sheet; what a change says goes under its own. */
type Place = "pause" | "mode" | "model" | "effort";

const placeOf = (change: AgentChange): Place => {
  if ("paused" in change) return "pause";
  if ("mode" in change) return "mode";
  return "effort" in change ? "effort" : "model";
};

/** The button beside the agent's name; the sheet opens from it. */
export function AgentButton(props: {
  api: PhoneApi;
  botId: string;
  name: string;
  crew: string;
  working: boolean;
}) {
  const a = useT().phoneAgent;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={a.open(props.name)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink-soft active:bg-sunken"
      >
        <SlidersHorizontal aria-hidden size={20} />
      </button>
      {open && <AgentSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function AgentSheet({
  api,
  botId,
  name,
  crew,
  working,
  onClose,
}: {
  api: PhoneApi;
  botId: string;
  name: string;
  crew: string;
  working: boolean;
  onClose(): void;
}) {
  const t = useT();
  const a = t.phoneAgent;
  const [agent, setAgent] = useState<PhoneAgent | null | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ place: Place; text: string; alert: boolean } | null>(null);
  /** A model of another engine, until the owner says to go. */
  const [moving, setMoving] = useState<PickedModel | null>(null);

  const load = () => {
    setAgent("loading");
    void api.agentSettings(botId).then(setAgent);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per sheet
  useEffect(load, []);

  const change = async (next: AgentChange, later?: string, place = placeOf(next)) => {
    setBusy(true);
    setSaid(null);
    const done = await api.setAgent(botId, next);
    setBusy(false);
    if (!done.ok) {
      const text = a.failed[done.reason ?? "failed"] ?? a.failed.failed ?? "";
      setSaid({ place, text, alert: true });
      return;
    }
    setAgent((now) => (now && now !== "loading" ? afterChange(now, next) : now));
    if (working && later) {
      setSaid({ place, text: later, alert: false });
    }
    if ("runsOn" in next) {
      // The computer fits the effort to the model, and knows what it runs on.
      const fresh = await api.agentSettings(botId);
      setAgent((now) => fresh ?? now);
    }
  };
  const run = ({ on, called }: PickedModel, own: PhoneAgent) => {
    // An older computer takes only the model of Claude Code.
    const next: AgentChange =
      own.agent === "claude" && on.agent === "claude"
        ? { model: (on.model ?? "default") as BotModel }
        : { runsOn: on };
    return change(next, t.chat.model.later(name, called));
  };

  /** What the last change said, under the group it changed, in sight. */
  const saidAt = (place: Place) =>
    said?.place === place && (
      <p
        role={said.alert ? "alert" : "status"}
        className={`text-sm ${place === "pause" ? "" : "px-3 pt-1"} ${said.alert ? "text-danger" : "text-ink-soft"}`}
      >
        {said.text}
      </p>
    );

  let body: ReactNode;
  if (agent === "loading") {
    body = <Skeleton label={a.loading} />;
  } else if (agent === null) {
    body = (
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-danger text-sm">
          {a.loadFailed}
        </p>
        <PhoneButton onClick={load} className="flex-none">
          {a.retry}
        </PhoneButton>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          {agent.crewPaused ? (
            <p className="text-ink-soft text-sm">{a.crewPaused(crew)}</p>
          ) : (
            <>
              <p className="text-ink-soft text-sm">
                {agent.paused ? a.paused(name) : a.running(name)}
              </p>
              <PhoneButton
                look={agent.paused ? "primary" : "quiet"}
                disabled={busy}
                onClick={() => void change({ paused: !agent.paused })}
                className="flex-none"
              >
                {agent.paused ? a.resume(name) : a.pause(name)}
              </PhoneButton>
              {saidAt("pause")}
            </>
          )}
        </section>
        <ModeChoices
          agent={agent}
          name={name}
          busy={busy}
          pick={(mode) => void change({ mode }, t.chat.mode.later(name, t.chat.mode.names[mode]))}
          said={saidAt("mode")}
        />
        {agent.engines || agent.agent === "claude" ? (
          <>
            <ModelSection
              agent={agent}
              name={name}
              busy={busy}
              working={working}
              pick={(picked) => {
                if (picked.on.agent === agent.agent) {
                  void run(picked, agent);
                } else {
                  setMoving(picked);
                }
              }}
              said={saidAt("model")}
            />
            <EffortSection
              agent={agent}
              name={name}
              busy={busy}
              pick={(next, called) =>
                void change(next, t.chat.effort.later(name, called), "effort")
              }
              said={saidAt("effort")}
            />
          </>
        ) : (
          <p className="text-muted text-sm">{a.otherEngine(name)}</p>
        )}
      </div>
    );
  }

  return (
    <>
      <Sheet title={a.open(name)} onClose={onClose} busy={busy}>
        {body}
      </Sheet>
      {moving && agent && agent !== "loading" && (
        <EngineMove
          name={name}
          picked={moving}
          onMove={() => run(moving, agent)}
          onClose={() => setMoving(null)}
        />
      )}
    </>
  );
}

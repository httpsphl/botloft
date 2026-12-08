// An agent's settings from its chat (spec 28.16): pause or resume it, and,
// on Claude Code, pick the model and the effort it runs on, with the same
// words as the computer's pickers.

import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useT } from "../i18n";
import { modelName } from "../lib/models";
import type { BotEffort, BotModel, PhoneAgent } from "../lib/protocol.gen";
import type { AgentChange } from "./agentTalk";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { Sheet } from "./shell/Sheet";
import { Skeleton } from "./shell/Skeleton";

const MODELS: BotModel[] = ["default", "fable", "opus", "sonnet", "haiku"];
/** The groups of the sheet; what a change says goes under its own. */
type Place = "pause" | "model" | "effort";
const LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;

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

/** One choice of a group, as a row a thumb finds. */
function Choice(props: {
  group: string;
  checked: boolean;
  disabled: boolean;
  label: ReactNode;
  hint: string;
  onPick(): void;
}) {
  return (
    <label className="flex min-h-12 items-start gap-3 rounded-xl px-3 py-2 active:bg-sunken">
      <input
        type="radio"
        name={props.group}
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onPick}
        className="mt-1 h-5 w-5 flex-none accent-ink"
      />
      <span className="flex min-w-0 flex-col">
        <span className={props.checked ? "font-semibold" : ""}>{props.label}</span>
        <span className="text-muted text-sm">{props.hint}</span>
      </span>
    </label>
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
  const m = t.chat.model;
  const e = t.chat.effort;
  const [agent, setAgent] = useState<PhoneAgent | null | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ place: Place; text: string; alert: boolean } | null>(null);

  const load = () => {
    setAgent("loading");
    void api.agentSettings(botId).then(setAgent);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per sheet
  useEffect(load, []);

  const change = async (next: AgentChange, later?: string) => {
    const place: Place = "paused" in next ? "pause" : "model" in next ? "model" : "effort";
    setBusy(true);
    setSaid(null);
    const done = await api.setAgent(botId, next);
    setBusy(false);
    if (!done.ok) {
      const text = a.failed[done.reason ?? "failed"] ?? a.failed.failed ?? "";
      setSaid({ place, text, alert: true });
      return;
    }
    setAgent((now) => (now && now !== "loading" ? { ...now, ...next } : now));
    if (working && later) {
      setSaid({ place, text: later, alert: false });
    }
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
        <PhoneButton onClick={load}>{a.retry}</PhoneButton>
      </div>
    );
  } else {
    const inUse = agent.modelInUse ? modelName(agent.modelInUse) : null;
    const recommended =
      agent.effortDefault && agent.effortDefault !== "none" ? agent.effortDefault : null;
    const effortHint = (level: BotEffort) =>
      level === "default"
        ? recommended
          ? e.recommendedFor(inUse ?? m.names[agent.model])
          : e.unknown(name)
        : e.hints[level](name);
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
              >
                {agent.paused ? a.resume(name) : a.pause(name)}
              </PhoneButton>
              {saidAt("pause")}
            </>
          )}
        </section>
        {agent.agent === "claude" ? (
          <>
            <fieldset className="flex flex-col">
              <legend className="mb-1 font-semibold">{m.title}</legend>
              {MODELS.map((model) => (
                <Choice
                  key={model}
                  group="agent-model"
                  checked={agent.model === model}
                  disabled={busy}
                  label={m.names[model]}
                  hint={model === "default" ? m.hints.default(name, inUse) : m.hints[model](name)}
                  onPick={() => void change({ model }, m.later(name, m.names[model]))}
                />
              ))}
              <p className="px-3 pt-1 text-muted text-xs">{m.cost}</p>
              {saidAt("model")}
            </fieldset>
            {agent.effortDefault === "none" ? (
              <p className="text-muted text-sm">{e.none(name, inUse ?? e.thisModel)}</p>
            ) : (
              <fieldset className="flex flex-col">
                <legend className="mb-1 font-semibold">{e.title}</legend>
                {(["default", ...LEVELS] as BotEffort[]).map((level) => (
                  <Choice
                    key={level}
                    group="agent-effort"
                    checked={agent.effort === level}
                    disabled={busy}
                    label={
                      level === "default" ? (
                        e.useRecommended
                      ) : (
                        <>
                          {e.names[level]}
                          {level === recommended && (
                            <span className="ml-2 font-normal text-muted text-xs">
                              {e.recommended}
                            </span>
                          )}
                        </>
                      )
                    }
                    hint={effortHint(level)}
                    onPick={() =>
                      void change(
                        { effort: level },
                        e.later(
                          name,
                          level !== "default"
                            ? e.names[level]
                            : recommended
                              ? e.names[recommended]
                              : e.recommended,
                        ),
                      )
                    }
                  />
                ))}
                <p className="px-3 pt-1 text-muted text-xs">{e.cost}</p>
                {saidAt("effort")}
              </fieldset>
            )}
          </>
        ) : (
          <p className="text-muted text-sm">{a.otherEngine(name)}</p>
        )}
      </div>
    );
  }

  return (
    <Sheet title={a.open(name)} onClose={onClose} busy={busy}>
      {body}
    </Sheet>
  );
}

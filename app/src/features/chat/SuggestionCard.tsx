// The crew's chief suggesting a new bot (spec 10.2). The owner can change
// the name, role, model and instructions before creating it, or say no
// with a note for the chief. Once answered it shrinks to one line.

import { Ban, Check, TimerOff, UserPlus } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { modelLabel, modelOptions } from "../../lib/modelChoices";
import type { AgentKind, ApprovalItem, Bot, BotEffort, BotModel } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { NoteArea, SectionCard, SettledLine } from "../../ui/ChatCard";
import { SelectField, TextArea, TextField } from "../../ui/Field";
import { RunsOnField } from "../bots/RunsOnField";
import { engineNamed, useNewAgentEngine } from "../bots/useEngines";
import { useSuggestedModel } from "../models/useModelChoices";
import { useAnswer } from "./useAnswer";

export const SUGGEST_TOOL = "mcp__botloft__suggest_bot";

const EFFORTS: BotEffort[] = ["default", "low", "medium", "high", "xhigh", "max"];

interface Suggestion {
  name: string;
  role: string;
  instructions: string;
  model?: BotModel;
  effort?: BotEffort;
  /** Absent when only one engine is on (spec 30.6). */
  runs_on?: AgentKind;
  reason: string;
}

/** The suggestion in the request's input; empty fields if it is cut short. */
export function suggestionOf(input: string): Suggestion {
  try {
    const parsed = JSON.parse(input) as Partial<Suggestion>;
    const engine = engineNamed(parsed.runs_on);
    return {
      name: parsed.name ?? "",
      role: parsed.role ?? "",
      instructions: parsed.instructions ?? "",
      ...(parsed.model && { model: parsed.model }),
      ...(parsed.effort && { effort: parsed.effort }),
      ...(engine && { runs_on: engine }),
      reason: parsed.reason ?? "",
    };
  } catch {
    return { name: "", role: "", instructions: input, reason: "" };
  }
}

export function SuggestionCard({ approval, bot }: { approval: ApprovalItem; bot: Bot }) {
  const t = useT();
  const s = t.chat.suggestion;
  const asked = suggestionOf(approval.input);
  const [edited, setEdited] = useState<Suggestion>(asked);
  const { note, setNote, busy, answer } = useAnswer(approval, {
    allow: s.createFailed,
    deny: s.declineFailed,
  });
  const pending = approval.status === "pending";
  // The models offered are Claude's; another engine has its own, picked in
  // the new agent's chat, and an Antigravity model's effort is in its name.
  const preferred = useNewAgentEngine();
  const engine = edited.runs_on ?? preferred;
  const { choices, model } = useSuggestedModel(edited.model, pending);
  if (!pending) {
    return <Answered approval={approval} />;
  }
  const changed = JSON.stringify(edited) !== JSON.stringify(asked);
  const effortName = (level: BotEffort) =>
    level === "default" ? t.chat.effort.recommended : t.chat.effort.names[level];
  const set = (field: keyof Suggestion) => (value: string) =>
    setEdited((current) => ({ ...current, [field]: value }));

  return (
    <SectionCard
      label={s.title(bot.name)}
      icon={UserPlus}
      tone="accent"
      footer={
        <>
          <NoteArea
            label={s.noteLabel(bot.name)}
            value={note}
            onChange={setNote}
            placeholder={s.notePlaceholder(bot.name)}
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={Check}
              disabled={busy || !edited.name.trim()}
              onClick={() => answer(true, changed ? JSON.stringify(edited) : undefined)}
            >
              {s.create}
            </Button>
            <Button icon={Ban} disabled={busy} onClick={() => answer(false)}>
              {s.decline}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-3 px-4 py-3">
        {asked.reason && (
          <p className="text-ink-soft text-sm" data-selectable>
            <span className="font-medium text-ink">{s.why}: </span>
            {asked.reason}
          </p>
        )}
        <TextField
          label={s.name}
          value={edited.name}
          onChange={(event) => set("name")(event.target.value)}
        />
        <RunsOnField engine={engine} onChange={set("runs_on")} />
        {engine !== "agy" && (
          <div className={`grid gap-3 ${engine === "claude" ? "grid-cols-2" : ""}`}>
            {engine === "claude" && (
              <SelectField
                label={s.model}
                value={model}
                onChange={(event) => set("model")(event.target.value)}
                options={modelOptions(choices, t.chat.model)}
              />
            )}
            <SelectField
              label={t.chat.effort.title}
              value={edited.effort ?? "default"}
              onChange={(event) => set("effort")(event.target.value)}
              options={EFFORTS.map((value) => ({ value, label: effortName(value) }))}
            />
          </div>
        )}
        <TextField
          label={s.role}
          value={edited.role}
          onChange={(event) => set("role")(event.target.value)}
        />
        <TextArea
          label={s.instructions}
          value={edited.instructions}
          rows={5}
          onChange={(event) => set("instructions")(event.target.value)}
        />
        <p className="text-muted text-xs">{s.startsNow(bot.name)}</p>
      </div>
    </SectionCard>
  );
}

/** One line once answered; what was suggested stays a click away. */
function Answered({ approval }: { approval: ApprovalItem }) {
  const t = useT();
  const s = t.chat.suggestion;
  const suggestion = suggestionOf(approval.input);
  const name = suggestion.name || s.name;
  const [icon, text, tone] =
    approval.status === "allowed"
      ? ([Check, s.created(name), "ok"] as const)
      : approval.status === "denied"
        ? ([Ban, s.declined(name), "danger"] as const)
        : ([TimerOff, s.expired(name), "quiet"] as const);
  return (
    <SettledLine
      icon={icon}
      tone={tone}
      text={text}
      note={approval.note}
      details={
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted">{s.role}</dt>
          <dd>{suggestion.role}</dd>
          {suggestion.runs_on && (
            <>
              <dt className="text-muted">{t.bots.dialog.agent.title}</dt>
              <dd>{t.bots.dialog.agent.engine[suggestion.runs_on]}</dd>
            </>
          )}
          {suggestion.model && (
            <>
              <dt className="text-muted">{s.model}</dt>
              <dd>{modelLabel(suggestion.model, t.chat.model)}</dd>
            </>
          )}
          {suggestion.effort && suggestion.effort !== "default" && (
            <>
              <dt className="text-muted">{t.chat.effort.title}</dt>
              <dd>{t.chat.effort.names[suggestion.effort]}</dd>
            </>
          )}
          <dt className="text-muted">{s.instructions}</dt>
          <dd className="whitespace-pre-wrap">{suggestion.instructions}</dd>
        </dl>
      }
    />
  );
}

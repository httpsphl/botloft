// The main assistant asking to follow something for the owner (spec 49.4):
// a thing that may change, or a goal. Each check is a routine, so the owner
// can change the title, what to check and when before saying yes, or say no
// with a note. Once answered it shrinks to one line.

import { Ban, Check, Eye, TimerOff } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import {
  type ApprovalItem,
  type Bot,
  FIELD_LIMITS,
  type Schedule,
  type TrackerKind,
} from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { NoteArea, SectionCard, SettledLine } from "../../ui/ChatCard";
import { TextArea, TextField } from "../../ui/Field";
import { describeSchedule, systemZone } from "../routines/describe";
import { formOf, type RoutineForm, scheduleOf } from "../routines/form";
import { ScheduleFields } from "../routines/ScheduleFields";

export const TRACK_TOOL = "mcp__botloft__track";

/** The request's input, as the tool takes it. */
interface Asked {
  title: string;
  kind: TrackerKind;
  check: string;
  schedule: Schedule;
  category?: string;
  timezone?: string;
}

const TITLE_MAX = 80;

/** The request in the approval's input; defaults for what is cut short. */
export function askedOf(input: string): Asked {
  const blank: Asked = {
    title: "",
    kind: "watch",
    check: "",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" },
  };
  try {
    return { ...blank, ...(JSON.parse(input) as Partial<Asked>) };
  } catch {
    return { ...blank, check: input };
  }
}

/** The form the owner edits: the title is the routine's name, the check its prompt. */
function formOfAsked(asked: Asked): RoutineForm {
  return formOf({
    name: asked.title,
    prompt: asked.check,
    schedule: asked.schedule,
    timezone: asked.timezone ?? systemZone(),
    overlap: "skip",
    missed: "run_once",
  });
}

/** What the owner left in the form, over what was asked. */
function editedOf(asked: Asked, form: RoutineForm): Asked {
  return {
    ...asked,
    title: form.name,
    check: form.prompt,
    schedule: scheduleOf(form),
    timezone: form.timezone,
  };
}

export function TrackRequestCard({ approval, bot }: { approval: ApprovalItem; bot: Bot }) {
  const t = useT();
  const r = t.trackers;
  const api = useApi();
  const asked = askedOf(approval.input);
  const [form, setForm] = useState<RoutineForm>(() => formOfAsked(asked));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (approval.status !== "pending") {
    return <Answered approval={approval} />;
  }
  const change = (patch: Partial<RoutineForm>) => setForm((current) => ({ ...current, ...patch }));

  const answer = async (allow: boolean) => {
    setBusy(true);
    setError(null);
    const edited = editedOf(asked, form);
    const original = editedOf(asked, formOfAsked(asked));
    const changed = JSON.stringify(edited) !== JSON.stringify(original);
    const trimmed = note.trim();
    try {
      await api.call("approvals.answer", {
        approvalId: approval.approvalId,
        allow,
        ...(!allow && trimmed ? { note: trimmed } : {}),
        ...(allow && changed ? { input: JSON.stringify(edited) } : {}),
      });
    } catch (failure) {
      const reasons = t.routines.dialog.reasons;
      const reason = failure instanceof RpcError ? failure.reason : undefined;
      const worded = reason && reason in reasons ? reasons[reason as keyof typeof reasons] : null;
      setError(worded ?? `${allow ? r.followFailed : r.declineFailed}: ${errorText(failure)}`);
    }
    setBusy(false);
  };

  return (
    <SectionCard
      label={r.title(bot.name)}
      icon={Eye}
      tone="accent"
      footer={
        <>
          <NoteArea
            label={r.noteLabel(bot.name)}
            value={note}
            onChange={setNote}
            placeholder={r.notePlaceholder(bot.name)}
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={Check}
              disabled={busy || !form.name.trim() || !form.prompt.trim()}
              onClick={() => answer(true)}
            >
              {r.follow}
            </Button>
            <Button icon={Ban} disabled={busy} onClick={() => answer(false)}>
              {r.decline}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-4 py-3">
        <p className="text-muted text-xs">{asked.kind === "goal" ? r.kindGoal : r.kindWatch}</p>
        <TextField
          label={r.fieldTitle}
          value={form.name}
          max={TITLE_MAX}
          onChange={(event) => change({ name: event.target.value })}
        />
        <TextArea
          label={r.fieldCheck(bot.name)}
          value={form.prompt}
          max={FIELD_LIMITS.message}
          rows={4}
          onChange={(event) => change({ prompt: event.target.value })}
        />
        <ScheduleFields form={form} change={change} bot={bot.name} />
        <p className="text-muted text-xs">{r.explain(bot.name)}</p>
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

/** One line once answered; what was asked stays a click away. */
function Answered({ approval }: { approval: ApprovalItem }) {
  const t = useT();
  const r = t.trackers;
  const asked = askedOf(approval.input);
  const title = asked.title || r.fieldTitle;
  const [icon, text, tone] =
    approval.status === "allowed"
      ? ([Check, r.followed(title), "ok"] as const)
      : approval.status === "denied"
        ? ([Ban, r.declined(title), "danger"] as const)
        : ([TimerOff, r.expired(title), "quiet"] as const);
  return (
    <SettledLine
      icon={icon}
      tone={tone}
      text={text}
      note={approval.note}
      details={
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted">{t.routines.dialog.when}</dt>
          <dd>{describeSchedule(asked.schedule, t.routines.when)}</dd>
          <dd className="col-span-2 whitespace-pre-wrap">{asked.check}</dd>
        </dl>
      }
    />
  );
}

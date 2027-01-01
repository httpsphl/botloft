// Creating a routine for a bot, or editing one (spec 20.9): its name,
// what the bot should do, and when. Opened from a page of several agents,
// it first asks which one. For Claude's cloud (spec 54.6) a second step
// shows what leaves the computer before anything does. A refusal the daemon explains with a
// reason is worded here, in the owner's language.

import { type FormEvent, useState } from "react";
import { useT } from "../../i18n";
import { type Bot, FIELD_LIMITS, type Routine, type RoutinePlace } from "../../lib/protocol.gen";
import { placeName } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Dialog } from "../../ui/Dialog";
import { SelectField, TextArea, TextField } from "../../ui/Field";
import { CloudStep } from "./cloud/CloudStep";
import { cloudError } from "./cloud/cloudError";
import { PlaceField } from "./cloud/PlaceField";
import { useCloudCheck } from "./cloud/useCloudCheck";
import { useCloudCopy } from "./cloud/useCloudCopy";
import { useSaveRoutine } from "./cloud/useSaveRoutine";
import { describeSchedule } from "./describe";
import { blankForm, formOf, type RoutineForm, scheduleOf } from "./form";
import { MoreOptions } from "./MoreOptions";
import { ScheduleFields } from "./ScheduleFields";

type Props = {
  /** Whose routine it is; with `choices`, the agent picked first. */
  bot: Bot;
  /** The agents a new routine may be for, where it could be any of them. */
  choices?: Bot[];
  onClose(): void;
  /** A new routine's name and request, already written (a lesson, spec 21.13). */
  start?: { name: string; prompt: string };
  /** Only schedules that repeat by themselves (the news routine, spec 49.5). */
  repeating?: boolean;
} & ({ routine?: undefined } | { routine: Routine });

export function RoutineDialog({
  bot: first,
  choices,
  routine,
  start,
  repeating = false,
  onClose,
}: Props) {
  const t = useT();
  const d = t.routines.dialog;
  const c = t.cloudRoutines;
  const { save, saved } = useSaveRoutine(routine);
  const crews = useApp((state) => state.crews);
  const [bot, setBot] = useState(first);
  const pick = !routine && choices && choices.length > 1 ? choices : null;
  // Agents of different crews may share a name: the crew tells them apart.
  const mixed = new Set(pick?.map((choice) => choice.crewId)).size > 1;
  const [form, setForm] = useState<RoutineForm>(() =>
    routine ? formOf(routine) : { ...blankForm(), ...start },
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<RoutineForm>) => setForm((current) => ({ ...current, ...patch }));

  const [place, setPlace] = useState<RoutinePlace>(routine?.cloud ? "claude_cloud" : "computer");
  const [step, setStep] = useState<"form" | "cloud">("form");
  const cloud = place === "claude_cloud";
  const schedule = scheduleOf(form);
  const state = useCloudCheck(
    cloud
      ? {
          botId: bot.id,
          schedule,
          timezone: form.timezone,
          prompt: form.prompt,
          routineId: saved()?.id ?? null,
        }
      : null,
  );
  const copy = useCloudCopy(bot.id, step === "cloud");
  const ready = !cloud || state.check?.blocks.length === 0;
  // There already and as it should be: saving is enough (spec 54.6).
  const settled =
    routine?.cloud && (routine.cloud.problem === null || routine.cloud.problem === "switch");
  const confirms = cloud && !settled;

  const store = async (sendCopy?: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await save(
        {
          botId: bot.id,
          name: form.name,
          prompt: form.prompt,
          schedule,
          timezone: form.timezone,
          overlap: form.overlap,
          missed: form.missed,
        },
        place,
        sendCopy,
      );
      onClose();
    } catch (failure) {
      setError(cloudError(t, failure));
      setBusy(false);
      if (sendCopy) {
        // What is shown is what is sent: it may be this that changed.
        void copy.reload();
      }
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirms) {
      setError(null);
      setStep("cloud");
    } else {
      void store();
    }
  };

  const formId = "routine-form";
  if (step === "cloud") {
    const moved = saved();
    return (
      <Dialog
        // A dialog of its own: it opens at the top, not where the form was.
        key="cloud"
        title={settled ? c.reviewTitle : c.title}
        onClose={onClose}
        width="lg"
        footer={
          <>
            <Button disabled={busy} onClick={() => setStep("form")}>
              {c.back}
            </Button>
            <Button
              variant="primary"
              disabled={
                busy ||
                copy.reading ||
                !copy.copy ||
                copy.error !== null ||
                copy.copy.problems.length > 0
              }
              onClick={() => void store(copy.send)}
            >
              {busy ? c.creating : settled ? c.send : c.create}
            </Button>
          </>
        }
      >
        <CloudStep
          bot={bot}
          name={form.name}
          prompt={form.prompt}
          schedule={describeSchedule(schedule, t.routines.when)}
          timezone={form.timezone}
          firstAt={settled ? null : (state.check?.nextRunAt ?? null)}
          state={copy}
        />
        {busy && (
          <p role="status" className="mt-4 text-muted text-sm">
            {c.creatingHint}
          </p>
        )}
        {error && (
          <div className="mt-4">
            <Callout tone="danger" title={error}>
              {moved && !moved.cloud && <p>{c.stayed}</p>}
            </Callout>
          </div>
        )}
      </Dialog>
    );
  }

  return (
    <Dialog
      title={routine ? d.editTitle(routine.name) : d.newTitle(bot.name)}
      onClose={onClose}
      width="lg"
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy || !ready}>
            {busy && (cloud || routine?.cloud)
              ? c.creating
              : confirms
                ? c.continue
                : routine
                  ? d.save
                  : d.create}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {pick && (
          <SelectField
            label={d.agent}
            value={bot.id}
            options={pick.map((choice) => ({
              value: choice.id,
              label: mixed ? `${choice.name} · ${placeName(t, crews[choice.crewId])}` : choice.name,
            }))}
            onChange={(event) =>
              setBot(pick.find((choice) => choice.id === event.target.value) ?? bot)
            }
          />
        )}
        <TextField
          label={d.name}
          value={form.name}
          max={80}
          onChange={(event) => change({ name: event.target.value })}
          placeholder={d.namePlaceholder}
          autoFocus
          required
        />
        <TextArea
          label={d.prompt(bot.name)}
          value={form.prompt}
          max={FIELD_LIMITS.message}
          rows={4}
          onChange={(event) => change({ prompt: event.target.value })}
          placeholder={d.promptPlaceholder}
          required
        />
        <ScheduleFields form={form} change={change} bot={bot.name} repeating={repeating} />
        {!repeating && (
          <PlaceField
            bot={bot}
            place={place}
            state={state}
            onChange={(next) => {
              setError(null);
              setPlace(next);
            }}
          />
        )}
        {cloud && settled && (
          <div>
            <Button size="sm" disabled={!ready || busy} onClick={() => setStep("cloud")}>
              {c.review}
            </Button>
          </div>
        )}
        <MoreOptions form={form} change={change} cloud={cloud} />
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

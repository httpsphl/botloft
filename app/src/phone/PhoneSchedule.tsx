// "When" for a routine made on the phone (spec 28.19): the computer's form
// (features/routines/form.ts) at a thumb's size. A signal and a cron
// expression stay on the computer, where they come with their help.

import { weekdayName } from "../features/routines/describe";
import type { Frequency, RoutineForm, Unit } from "../features/routines/form";
import { useT } from "../i18n";
import { Field, fieldClass } from "./making";

/** What the phone offers. */
export const PHONE_FREQUENCIES: Frequency[] = [
  "daily",
  "weekdays",
  "days",
  "interval",
  "once",
  "manual",
];

export function PhoneSchedule({
  form,
  change,
  bot,
  disabled,
}: {
  form: RoutineForm;
  change(patch: Partial<RoutineForm>): void;
  /** The agent's name, for the hint of a routine run by hand. */
  bot: string;
  disabled: boolean;
}) {
  const d = useT().routines.dialog;
  const toggleDay = (day: number) =>
    change({
      days: form.days.includes(day) ? form.days.filter((one) => one !== day) : [...form.days, day],
    });

  const time = (
    <Field label={d.at}>
      {(id) => (
        <input
          id={id}
          type="time"
          required
          value={form.time}
          onChange={(event) => change({ time: event.target.value })}
          className={fieldClass}
        />
      )}
    </Field>
  );

  return (
    <fieldset disabled={disabled} className="flex flex-col gap-3">
      <Field label={d.when}>
        {(id) => (
          <select
            id={id}
            value={form.frequency}
            onChange={(event) => change({ frequency: event.target.value as Frequency })}
            className={fieldClass}
          >
            {PHONE_FREQUENCIES.map((one) => (
              <option key={one} value={one}>
                {d.frequency[one]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {form.frequency === "days" && (
        <fieldset aria-label={d.frequency.days} className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const on = form.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={on}
                aria-label={weekdayName(day)}
                onClick={() => toggleDay(day)}
                className={`grid h-11 place-items-center rounded-xl border text-sm ${
                  on
                    ? "border-accent bg-accent/12 font-medium text-accent-text"
                    : "border-line-strong text-ink-soft"
                }`}
              >
                {weekdayName(day, "narrow")}
              </button>
            );
          })}
        </fieldset>
      )}
      {form.frequency === "manual" ? (
        <p className="text-muted text-sm">{d.manualHint(bot)}</p>
      ) : form.frequency === "once" ? (
        <>
          <Field label={d.date} hint={d.onceHint}>
            {(id) => (
              <input
                id={id}
                type="date"
                required
                value={form.date}
                onChange={(event) => change({ date: event.target.value })}
                className={fieldClass}
              />
            )}
          </Field>
          {time}
        </>
      ) : form.frequency === "interval" ? (
        <Field label={d.every}>
          {(id) => (
            <div className="flex gap-2">
              <input
                id={id}
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={form.every}
                onChange={(event) => change({ every: Number(event.target.value) })}
                className={`${fieldClass} w-24 flex-none`}
              />
              <select
                aria-label={d.every}
                value={form.unit}
                onChange={(event) => change({ unit: event.target.value as Unit })}
                className={fieldClass}
              >
                <option value="minutes">{d.minutes}</option>
                <option value="hours">{d.hours}</option>
              </select>
            </div>
          )}
        </Field>
      ) : (
        time
      )}
    </fieldset>
  );
}

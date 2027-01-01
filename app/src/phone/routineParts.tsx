// What a routine's row and sheet share on the phone (spec 28.17): when it
// runs, in the app's words; how a run went; and a switch a thumb finds,
// with what turning it says.

import {
  CircleAlert,
  CircleCheck,
  Clock,
  Cloud,
  ExternalLink,
  LoaderCircle,
  SkipForward,
} from "lucide-react";
import { useState } from "react";
import { describeSchedule, nextText } from "../features/routines/describe";
import { type Messages, useT } from "../i18n";
import type { PhoneRoutine, RoutineRun } from "../lib/protocol.gen";
import { phoneButtonClass } from "./parts";
import type { PhoneApi } from "./phoneApi";

type Words = Messages["routines"];

/** "Weekdays at 09:00 · Next: tomorrow at 09:00", as the app's row says it. */
export function whenText(routine: PhoneRoutine, r: Words): string {
  const schedule = routine.schedule;
  const state = !routine.enabled
    ? r.off
    : schedule.kind === "wait"
      ? r.until(nextText(schedule.until, routine.timezone, r))
      : schedule.kind === "signal"
        ? r.waitsSignal
        : schedule.kind === "manual"
          ? r.waitsClick
          : routine.nextRunAt !== null
            ? r.next(nextText(routine.nextRunAt, routine.timezone, r))
            : r.off;
  return `${describeSchedule(schedule, r.when)} · ${state}`;
}

/** The words of a run, the same for the row's last run and the sheet's list. */
type RunWords = Pick<
  Words["runs"],
  "queued" | "done" | "nothingNew" | "failed" | "overlap" | "bot_paused" | "too_soon" | "missed"
>;

/** How a run went, with its icon and tone. */
export function RunLine({
  run,
  words,
  failed = words.failed,
  className = "",
}: {
  run: RoutineRun;
  words: RunWords;
  /** What a failure says: "failed 3 times in a row" on the row. */
  failed?: string;
  className?: string;
}) {
  const t = useT();
  const line = `flex items-center gap-1.5 ${className}`;
  // In Claude's cloud nobody here sees it run (spec 54.8).
  if (run.cloud && run.status === "queued") {
    return (
      <span className={`${line} text-muted`}>
        <Clock aria-hidden size={12} />
        {t.cloudRoutines.phone.waiting}
      </span>
    );
  }
  if (run.cloud && run.status === "failed") {
    return (
      <span className={`${line} text-danger`}>
        <CircleAlert aria-hidden size={12} />
        {t.cloudRoutines.row.failedShort}
      </span>
    );
  }
  switch (run.status) {
    case "queued":
      return (
        <span className={`${line} text-work`}>
          <LoaderCircle aria-hidden size={12} className="animate-spin" />
          {words.queued}
        </span>
      );
    case "done":
      return (
        <span className={`${line} ${run.nothingNew ? "text-muted" : "text-ok"}`}>
          <CircleCheck aria-hidden size={12} />
          {run.nothingNew ? words.nothingNew : words.done}
        </span>
      );
    case "failed":
      return (
        <span className={`${line} text-danger`}>
          <CircleAlert aria-hidden size={12} />
          {failed}
        </span>
      );
    case "skipped":
      return (
        <span className={`${line} text-muted`}>
          <SkipForward aria-hidden size={12} />
          {run.reason === "missed"
            ? words.missed(run.skippedCount)
            : run.reason === "bot_paused"
              ? words.bot_paused
              : run.reason === "too_soon"
                ? words.too_soon
                : words.overlap}
        </span>
      );
  }
}

/** That a routine runs in Claude's cloud, by its name. */
export function CloudMark() {
  const label = useT().cloudRoutines.cloud;
  return (
    <span className="inline-flex flex-none items-center gap-1 text-muted text-xs">
      <Cloud aria-hidden size={12} />
      {label}
    </span>
  );
}

/** "Follow in Claude": the routine's page, which opens in the Claude app. */
export function FollowLink({ url, label }: { url: string; label?: string }) {
  const c = useT().cloudRoutines;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`${phoneButtonClass("primary")} flex-none`}
    >
      <ExternalLink aria-hidden size={16} />
      {label ?? c.follow}
    </a>
  );
}

/** Turns a routine on or off; the switch moves when the computer says it did. */
export function useToggle(api: PhoneApi) {
  const p = useT().phoneRoutines;
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null);
  const toggle = async (routine: PhoneRoutine, enabled: boolean) => {
    setBusy(routine.id);
    setSaid(null);
    const done = await api.setRoutine(routine.id, enabled);
    setBusy(null);
    if (!done.ok) {
      const text = p.failed[done.reason ?? "failed"] ?? p.failed.failed ?? "";
      setSaid({ id: routine.id, text });
    }
  };
  /** What the last change of `id` said, where its switch is. */
  const saidOf = (id: string) => (said?.id === id ? said.text : null);
  return { busy, toggle, saidOf };
}

/** An on/off switch with a target a thumb finds (44 px), for the phone. */
export function PhoneSwitch({
  checked,
  label,
  disabled = false,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 flex-none items-center justify-center disabled:opacity-45"
    >
      <span
        aria-hidden
        className={`relative h-7 w-12 rounded-full transition-colors duration-200 ${
          checked ? "bg-accent" : "bg-field-line"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
}

// One routine in a list (spec 20.9): on or off, its name, when it runs,
// the next time and how the last run went, with Run now and a menu.

import { Ellipsis, History, Pencil, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { type Messages, useT } from "../../i18n";
import type { Bot, Routine, RoutineRun } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Menu } from "../../ui/Menu";
import { Switch } from "../../ui/Switch";
import { attempt } from "../../ui/toast";
import { BotAvatar } from "../bots/BotAvatar";
import { CloudLine, CloudTag, FollowButton } from "./cloud/CloudLine";
import { cloudError } from "./cloud/cloudError";
import { describeSchedule, nextText } from "./describe";
import { RoutineDialog } from "./RoutineDialog";
import { RoutineRuns } from "./RoutineRuns";
import { runLook } from "./runLook";

export function RoutineRow({
  routine,
  bot,
  showBot,
}: {
  routine: Routine;
  bot: Bot;
  showBot: boolean;
}) {
  const t = useT();
  const r = t.routines;
  const api = useApi();
  const putRoutine = useApp((state) => state.putRoutine);
  const [open, setOpen] = useState<"edit" | "runs" | "remove" | null>(null);
  const close = () => setOpen(null);

  // The cloud refuses with a reason the owner can act on (spec 54.10).
  const worded = (action: () => Promise<void>) =>
    action().catch((failure) => {
      throw routine.cloud ? new Error(cloudError(t, failure)) : failure;
    });

  const toggle = () =>
    attempt(r.failed.toggle, () =>
      worded(async () =>
        putRoutine(
          await api.call("routines.setEnabled", {
            routineId: routine.id,
            enabled: !routine.enabled,
          }),
        ),
      ),
    );
  const runNow = () =>
    attempt(r.failed.runNow, () => api.call("routines.runNow", { routineId: routine.id }));
  // An agent's wait (spec 20.14): its time does not change, and it runs
  // when what it waits for happens.
  const wait = routine.schedule.kind === "wait" ? routine.schedule : null;
  const edit = { label: r.edit, icon: Pencil, onSelect: () => setOpen("edit") };
  const runs = { label: r.runs.open, icon: History, onSelect: () => setOpen("runs") };
  const remove = { label: r.remove, icon: Trash2, danger: true, onSelect: () => setOpen("remove") };

  return (
    <li className="flex items-start gap-3 rounded-2xl bg-bubble px-4 py-3">
      <Switch
        checked={routine.enabled}
        label={r.toggle(routine.name)}
        onChange={toggle}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        {showBot && (
          <p className="mb-0.5 flex items-center gap-1.5 text-muted text-xs">
            <BotAvatar color={bot.color} botId={bot.id} size={14} />
            {bot.name}
          </p>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p
            className={`min-w-0 truncate font-medium ${routine.enabled ? "text-ink" : "text-muted"}`}
          >
            {routine.name}
          </p>
          {routine.cloud && <CloudTag />}
        </div>
        <p className="text-ink-soft text-sm">
          {describeSchedule(routine.schedule, r.when)}
          <span className="text-muted">
            {" · "}
            {!routine.enabled
              ? r.off
              : wait
                ? r.until(nextText(wait.until, routine.timezone, r))
                : routine.schedule.kind === "signal"
                  ? r.waitsSignal
                  : routine.schedule.kind === "manual"
                    ? r.waitsClick
                    : routine.nextRunAt !== null
                      ? r.next(nextText(routine.nextRunAt, routine.timezone, r))
                      : r.off}
          </span>
        </p>
        <CloudLine routine={routine} bot={bot.name} />
        {routine.lastRun && (
          <LastRun
            run={routine.lastRun}
            streak={routine.failStreak}
            words={r.last}
            onOpen={() => setOpen("runs")}
          />
        )}
        {routine.cloud && (
          <div className="mt-2">
            <FollowButton cloud={routine.cloud} />
          </div>
        )}
      </div>
      {!wait && !routine.cloud && (
        <Button size="sm" icon={Play} onClick={runNow}>
          {r.runNow}
        </Button>
      )}
      <Menu
        label={r.more(routine.name)}
        icon={Ellipsis}
        items={wait ? [runs, remove] : [edit, runs, remove]}
      />
      {open === "edit" && <RoutineDialog bot={bot} routine={routine} onClose={close} />}
      {open === "runs" && <RoutineRuns routine={routine} onClose={close} />}
      {open === "remove" && (
        <Confirm
          title={r.removeTitle(routine.name)}
          confirmLabel={r.remove}
          onClose={close}
          onConfirm={() =>
            attempt(r.failed.remove, () =>
              worded(async () =>
                putRoutine(await api.call("routines.archive", { routineId: routine.id })),
              ),
            )
          }
        >
          {routine.cloud ? t.cloudRoutines.removeBody : r.removeBody}
        </Confirm>
      )}
    </li>
  );
}

/** How the last run went; a click opens the list of runs. */
function LastRun({
  run,
  streak,
  words,
  onOpen,
}: {
  run: RoutineRun;
  /** Failures in a row (spec 20.3); from two, the next try waits longer. */
  streak: number;
  words: Messages["routines"]["last"];
  onOpen(): void;
}) {
  const t = useT();
  const open = t.routines.runs.open;
  // Who sent the signal it ran for (spec 20.13), while that bot is around.
  const sender = useApp((state) =>
    run.signal?.fromBotId ? (state.bots[run.signal.fromBotId]?.name ?? null) : null,
  );
  const look = runLook(run, words, t.cloudRoutines.row);
  return (
    <button
      type="button"
      title={open}
      onClick={onOpen}
      className={`mt-1 flex max-w-full items-center gap-1.5 rounded text-left text-xs underline-offset-2 hover:underline ${look.tone}`}
    >
      <look.icon aria-hidden size={12} className={`shrink-0 ${look.spins ? "animate-spin" : ""}`} />
      {run.status === "failed" && !run.cloud && streak >= 2 ? words.failedRow(streak) : look.text}
      {sender && <span className="text-muted">· {words.signalFrom(sender)}</span>}
    </button>
  );
}

// One run in the list of a routine's runs (spec 20.9): when it was, how it
// went, who asked for it, and the ways on from there: the chat where it
// happened and running it again.

import { MessageCircle, RotateCw } from "lucide-react";
import { type Messages, useT } from "../../i18n";
import { when } from "../../lib/format";
import type { RoutineRun } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { runLook } from "./runLook";

/** How late a run may start and still be on time, as the daemon counts it (spec 20.4). */
const ON_TIME_MS = 2 * 60_000;

export function RunRow({
  run,
  latest,
  busy,
  onAgain,
  onOpen,
}: {
  run: RoutineRun;
  /** The last one: if it did not go well, running it again is said in words. */
  latest: boolean;
  /** One was just asked for, or another would only be skipped. */
  busy: boolean;
  /** Missing for an agent's wait: what it waited for is over. */
  onAgain?: (() => void) | undefined;
  onOpen(): void;
}) {
  const t = useT();
  const r = t.routines;
  const look = runLook(run, r.runs, t.cloudRoutines.row);
  const asked = useAsked(run);
  // One that never started is not run "again".
  const again = run.status === "skipped" ? r.runNow : r.runs.again;
  const said = latest && (run.status === "failed" || run.status === "skipped");
  return (
    <li className="flex items-start gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-150 focus-within:bg-sunken hover:bg-sunken">
      <time
        className="w-28 shrink-0 pt-1 text-muted text-xs tabular-nums"
        dateTime={new Date(run.scheduledFor).toISOString()}
      >
        {when(run.scheduledFor)}
      </time>
      <div className="min-w-0 flex-1 py-0.5">
        <span className={`flex min-w-0 items-center gap-1.5 ${look.tone}`}>
          <look.icon
            aria-hidden
            size={13}
            className={`shrink-0 ${look.spins ? "animate-spin" : ""}`}
          />
          {look.text}
        </span>
        {asked && <p className="mt-0.5 text-muted text-xs">{asked}</p>}
        {run.signal?.note && (
          <p title={run.signal.note} className="mt-0.5 truncate text-muted text-xs">
            {r.runs.note(run.signal.note)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onAgain && !run.cloud && run.status !== "queued" && (
          <Button
            variant={said ? "secondary" : "ghost"}
            size="sm"
            icon={RotateCw}
            disabled={busy}
            onClick={onAgain}
            {...(said ? {} : { label: again })}
          >
            {said ? again : undefined}
          </Button>
        )}
        {run.messageId !== null ? (
          <Button
            variant="ghost"
            size="sm"
            icon={MessageCircle}
            label={r.runs.openChat}
            onClick={onOpen}
          />
        ) : (
          // Nothing to open; the buttons above and below stay in line.
          <span aria-hidden className="w-7" />
        )}
      </div>
    </li>
  );
}

/** What made it run, in a line; nothing for one from before that was kept. */
function useAsked(run: RoutineRun): string | null {
  const words = useT().routines.runs.asked;
  const sender = useApp((state) =>
    run.signal?.fromBotId ? (state.bots[run.signal.fromBotId]?.name ?? null) : null,
  );
  return askedText(run, sender, words);
}

export function askedText(
  run: RoutineRun,
  sender: string | null,
  words: Messages["routines"]["runs"]["asked"],
): string | null {
  switch (run.askedBy) {
    case "owner":
      return run.signal ? words.ownerSignal(sender) : words.owner;
    case "signal":
      return words.signal(sender);
    case "wait":
      return run.waited === "timed_out" ? words.timedOut : words.happened;
    case "schedule":
      // The line above already says the computer was off.
      if (run.reason === "missed") {
        return null;
      }
      // In the cloud it ran on time, whenever this computer saw it.
      return !run.cloud && run.createdAt - run.scheduledFor > ON_TIME_MS
        ? words.late(when(run.createdAt))
        : words.schedule;
    default:
      return null;
  }
}

// A routine's past runs (spec 20.9), newest first, from `routines.runs`:
// when each was and how it went, so the owner sees more than the last one.

import { CircleAlert, CircleCheck, LoaderCircle, SkipForward } from "lucide-react";
import { useEffect, useState } from "react";
import { type Messages, useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Routine, RoutineRun } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { Dialog } from "../../ui/Dialog";

/** How many runs it reads: the latest, enough to see a pattern. */
const LIMIT = 30;

export function RoutineRuns({ routine, onClose }: { routine: Routine; onClose(): void }) {
  const words = useT().routines.runs;
  const api = useApi();
  const [runs, setRuns] = useState<RoutineRun[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    api.call("routines.runs", { routineId: routine.id, limit: LIMIT }).then(
      (found) => alive && setRuns(found),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [api, routine.id]);

  return (
    <Dialog title={words.title(routine.name)} onClose={onClose}>
      {failed ? (
        <Callout tone="danger" title={words.failedToLoad} />
      ) : runs === null ? (
        <LoaderCircle aria-hidden size={16} className="mx-auto my-6 animate-spin text-muted" />
      ) : runs.length === 0 ? (
        <p className="py-6 text-center text-muted text-sm">{words.empty}</p>
      ) : (
        <ul aria-label={words.title(routine.name)} className="flex flex-col gap-0.5">
          {runs.map((run) => (
            <li key={run.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm">
              <time
                className="w-28 shrink-0 text-muted text-xs tabular-nums"
                dateTime={new Date(run.scheduledFor).toISOString()}
              >
                {when(run.scheduledFor)}
              </time>
              <Status run={run} words={words} />
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function Status({ run, words }: { run: RoutineRun; words: Messages["routines"]["runs"] }) {
  const line = "flex min-w-0 items-center gap-1.5";
  switch (run.status) {
    case "queued":
      return (
        <span className={`${line} text-work`}>
          <LoaderCircle aria-hidden size={13} className="animate-spin" />
          {words.queued}
        </span>
      );
    case "done":
      return (
        <span className={`${line} ${run.nothingNew ? "text-muted" : "text-ok"}`}>
          <CircleCheck aria-hidden size={13} />
          {run.nothingNew ? words.nothingNew : words.done}
        </span>
      );
    case "failed":
      return (
        <span className={`${line} text-danger`}>
          <CircleAlert aria-hidden size={13} />
          {words.failed}
        </span>
      );
    case "skipped":
      return (
        <span className={`${line} text-muted`}>
          <SkipForward aria-hidden size={13} />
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

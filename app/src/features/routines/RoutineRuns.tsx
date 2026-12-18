// A routine's past runs (spec 20.9), newest first, so the owner sees more
// than the last one: when each was, how it went and who asked for it, with
// its part of the chat and running it again a click away.

import { LoaderCircle } from "lucide-react";
import { useT } from "../../i18n";
import type { Routine, RoutineRun } from "../../lib/protocol.gen";
import { Dialog } from "../../ui/Dialog";
import { LoadError } from "../../ui/LoadError";
import { RunRow } from "./RunRow";
import { useRoutineRuns } from "./useRoutineRuns";
import { useRunActions } from "./useRunActions";

export function RoutineRuns({ routine, onClose }: { routine: Routine; onClose(): void }) {
  const words = useT().routines.runs;
  const { value: runs, error, retry } = useRoutineRuns(routine.id);
  const actions = useRunActions();
  const open = async (run: RoutineRun) => {
    if (await actions.open(run)) {
      onClose();
    }
  };
  // As the daemon counts them (spec 20.3): one at a time, or one more waiting.
  const going = runs?.filter((run) => run.status === "queued").length ?? 0;
  const full = going >= (routine.overlap === "skip" ? 1 : 2);
  const canRunAgain = routine.schedule.kind !== "wait";

  return (
    <Dialog title={words.title(routine.name)} width="lg" onClose={onClose}>
      {error !== null && <LoadError title={words.failedToLoad} error={error} onRetry={retry} />}
      {runs === null ? (
        error === null && (
          <LoaderCircle aria-hidden size={16} className="mx-auto my-6 animate-spin text-muted" />
        )
      ) : runs.length === 0 ? (
        <p className="py-6 text-center text-muted text-sm">{words.empty}</p>
      ) : (
        <ul aria-label={words.title(routine.name)} className="-mx-3 flex flex-col gap-0.5">
          {runs.map((run, index) => (
            <RunRow
              key={run.id}
              run={run}
              latest={index === 0}
              busy={actions.asking || full}
              onAgain={canRunAgain ? () => void actions.again(run) : undefined}
              onOpen={() => void open(run)}
            />
          ))}
        </ul>
      )}
    </Dialog>
  );
}

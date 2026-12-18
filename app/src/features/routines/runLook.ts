// How a run of a routine went, in a word, a color and a mark (spec 20.9):
// the same on the routine's line and in the list of its runs.

import { CircleAlert, CircleCheck, LoaderCircle, type LucideIcon, SkipForward } from "lucide-react";
import type { RoutineRun } from "../../lib/protocol.gen";

/** The words for each way a run ends, as the line or the list says them. */
export interface RunWords {
  queued: string;
  done: string;
  nothingNew: string;
  failed: string;
  overlap: string;
  bot_paused: string;
  too_soon: string;
  missed(count: number): string;
}

export interface RunLook {
  icon: LucideIcon;
  /** The text color's class. */
  tone: string;
  text: string;
  /** The mark turns while it runs. */
  spins: boolean;
}

export function runLook(run: RoutineRun, words: RunWords): RunLook {
  switch (run.status) {
    case "queued":
      return { icon: LoaderCircle, tone: "text-work", text: words.queued, spins: true };
    case "done":
      // The agent found nothing new and said so (spec 20.5): quiet, not a success to read.
      return run.nothingNew
        ? { icon: CircleCheck, tone: "text-muted", text: words.nothingNew, spins: false }
        : { icon: CircleCheck, tone: "text-ok", text: words.done, spins: false };
    case "failed":
      return { icon: CircleAlert, tone: "text-danger", text: words.failed, spins: false };
    case "skipped":
      return { icon: SkipForward, tone: "text-muted", text: skipText(run, words), spins: false };
  }
}

function skipText(run: RoutineRun, words: RunWords): string {
  switch (run.reason) {
    case "missed":
      return words.missed(run.skippedCount);
    case "bot_paused":
      return words.bot_paused;
    case "too_soon":
      return words.too_soon;
    default:
      return words.overlap;
  }
}

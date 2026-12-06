// An open row of the Following tab (spec 49.4): what is checked and how
// often, what it found so far, and what the owner can do.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Tracker } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { describeSchedule } from "../routines/describe";
import { TrackerButtons } from "./TrackerButtons";
import { TrackerTimeline } from "./TrackerTimeline";

/** A request this long starts folded. */
const FOLD_AT = 220;

export function TrackerOpen({
  tracker,
  bot,
  onChat,
}: {
  tracker: Tracker;
  bot: Bot;
  onChat(): void;
}) {
  const t = useT();
  const words = t.trackers.open;
  const routine = useApp((state) => state.routines[tracker.routineId]);
  const [unfolded, setUnfolded] = useState(false);
  const long = (routine?.prompt.length ?? 0) > FOLD_AT;
  return (
    <div className="flex flex-col gap-4 border-line border-t px-4 py-3">
      {routine && (
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium text-ink-soft text-xs">{words.checks}</dt>
            <dd className="text-ink">
              <span
                className={
                  long && !unfolded ? "line-clamp-3 whitespace-pre-wrap" : "whitespace-pre-wrap"
                }
              >
                {routine.prompt}
              </span>
              {long && (
                <button
                  type="button"
                  aria-expanded={unfolded}
                  onClick={() => setUnfolded((now) => !now)}
                  className="mt-0.5 text-muted text-xs hover:text-ink"
                >
                  {unfolded ? words.less : words.more}
                </button>
              )}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="font-medium text-ink-soft text-xs">{words.often}</dt>
            <dd className="text-ink">{describeSchedule(routine.schedule, t.routines.when)}</dd>
          </div>
        </dl>
      )}
      <TrackerTimeline tracker={tracker} />
      <TrackerButtons tracker={tracker} routine={routine} bot={bot} onChat={onChat} />
    </div>
  );
}

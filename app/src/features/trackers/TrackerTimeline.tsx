// What a followed thing found, newest first (spec 49.4): when, what, the
// note under it, and a mark by how much it matters.

import { CircleAlert, CircleCheck, CircleDot, LoaderCircle, Minus } from "lucide-react";
import { type Messages, useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Tracker, TrackerUpdate } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { TONES } from "../../ui/tone";
import { useTimeline } from "./useTimeline";

const MARKS = {
  change: { icon: CircleDot, color: "text-ink" },
  attention: { icon: CircleAlert, color: TONES.warn.text },
  done: { icon: CircleCheck, color: "text-ink-soft" },
  info: { icon: Minus, color: "text-muted" },
} as const;

function labelOf(level: TrackerUpdate["level"], words: Messages["trackers"]["open"]): string {
  switch (level) {
    case "change":
      return words.levelChange;
    case "attention":
      return words.levelAttention;
    case "done":
      return words.levelDone;
    case "info":
      return words.levelInfo;
  }
}

function Entry({ entry, words }: { entry: TrackerUpdate; words: Messages["trackers"]["open"] }) {
  const { icon: Icon, color } = MARKS[entry.level];
  // An ending says so, with its reason after it.
  const text =
    entry.level === "done" ? [words.levelDone, entry.text].filter(Boolean).join(": ") : entry.text;
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <Icon aria-hidden size={14} className={`mt-1 shrink-0 ${color}`} />
      <div className="min-w-0 flex-1">
        {/* An ending already starts with its word. */}
        {entry.level !== "done" && <span className="sr-only">{labelOf(entry.level, words)}: </span>}
        <p className={entry.level === "info" ? "text-muted" : "text-ink"}>{text}</p>
        {entry.note && <p className="text-ink-soft text-xs">{entry.note}</p>}
        <time
          className="text-muted text-xs tabular-nums"
          dateTime={new Date(entry.at).toISOString()}
        >
          {when(entry.at)}
        </time>
      </div>
    </li>
  );
}

/** Mount it for the open row only: it reads on mount. */
export function TrackerTimeline({ tracker }: { tracker: Tracker }) {
  const words = useT().trackers.open;
  const timeline = useTimeline(tracker);
  const { entries, hasMore, loading, error, more } = timeline;
  return (
    <section aria-label={words.timeline} className="flex flex-col gap-2">
      <h3 className="font-medium text-ink-soft text-xs">{words.timeline}</h3>
      {error !== null && <Callout tone="danger" title={words.timelineFailed} />}
      {entries.length === 0 ? (
        loading ? (
          <LoaderCircle aria-hidden size={16} className="mx-auto my-3 animate-spin text-muted" />
        ) : (
          error === null && <p className="text-muted text-sm">{words.timelineEmpty}</p>
        )
      ) : (
        <ul className="flex flex-col gap-2.5">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} words={words} />
          ))}
        </ul>
      )}
      {hasMore && (
        <div>
          <Button size="sm" disabled={loading} onClick={() => void more()}>
            {words.older}
          </Button>
        </div>
      )}
    </section>
  );
}

// One followed thing in the list (spec 49.4): its kind, title, what it last
// found and how fresh that is. It opens in place to show more.

import { ChevronDown, Eye, Target } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "../../i18n";
import type { Bot, Tracker } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Badge } from "../../ui/Badge";
import { attempt } from "../../ui/toast";
import { useTrackerActions } from "./actions";
import { TrackerOpen } from "./TrackerOpen";
import { metaLine } from "./trackerText";

export function TrackerRow({
  tracker,
  bot,
  open,
  onToggle,
  onChat,
}: {
  tracker: Tracker;
  bot: Bot;
  open: boolean;
  onToggle(): void;
  onChat(): void;
}) {
  const t = useT();
  const words = t.trackers.row;
  const actions = useTrackerActions();
  const routine = useApp((state) => state.routines[tracker.routineId]);
  const Icon = tracker.kind === "goal" ? Target : Eye;
  const meta = metaLine(tracker, routine, words, t.routines);
  // Arriving already open (from a news item): bring the row into view.
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) {
      item.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [open]);
  // And the keyboard starts on it, instead of nowhere after the tab changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as the row arrives
  useEffect(() => {
    if (open) {
      item.current
        ?.querySelector<HTMLElement>("button[aria-expanded]")
        ?.focus({ preventScroll: true });
    }
  }, []);
  const muted = tracker.state !== "active" && !tracker.attention;

  const toggle = () => {
    // Looking at what needed attention is seeing it.
    if (!open && tracker.attention) {
      void attempt(t.trackers.actions.failed.seen, () => actions.seen(tracker.id));
    }
    onToggle();
  };

  return (
    <li ref={item} className="rounded-2xl bg-bubble">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full items-start gap-3 rounded-2xl px-4 py-3 text-left transition-colors duration-150 hover:bg-line"
      >
        <Icon aria-hidden size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-ink-soft" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-start gap-2">
            <span
              className={`line-clamp-3 break-words font-medium ${muted ? "text-muted" : "text-ink"}`}
            >
              {tracker.title}
            </span>
            {tracker.attention && (
              <>
                <span
                  aria-hidden
                  className="live-dot shrink-0"
                  style={{ background: "var(--warn)" }}
                />
                <span className="sr-only">{words.attention}</span>
              </>
            )}
            {tracker.category && <Badge tone="quiet">{tracker.category}</Badge>}
          </span>
          <span className={`text-sm ${tracker.status ? "text-ink-soft" : "text-muted"}`}>
            {tracker.status || words.noStatus}
          </span>
          {meta && <span className="text-muted text-xs">{meta}</span>}
        </span>
        <ChevronDown
          aria-hidden
          size={16}
          className={`mt-1 shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <TrackerOpen tracker={tracker} bot={bot} onChat={onChat} />}
    </li>
  );
}

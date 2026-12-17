// The Following tab of the main assistant (spec 49.4): what the agent keeps
// an eye on for the owner, and a way to ask for more.

import { Eye, Plus, Target } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, TrackerId } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { useIsMain } from "../assistants/useMain";
import { clearTrackerOnArrival, trackerOnArrival } from "./arrival";
import { NewTrackerDialog } from "./NewTrackerDialog";
import { sortTrackers, useTrackers } from "./selectors";
import { TrackerRow } from "./TrackerRow";

export function FollowingPane({ bot, onChat }: { bot: Bot; onChat(): void }) {
  const words = useT().trackers.page;
  // Only the main assistant takes new things to follow (spec 49.4).
  const main = useIsMain(bot.id);
  // A news item may have sent the owner here to one followed thing.
  const [initialOpen] = useState(() => trackerOnArrival());
  useEffect(() => clearTrackerOnArrival(), []);
  const [open, setOpen] = useState<TrackerId | null>(initialOpen);
  // The row opened while it needed attention: it keeps its place until closed.
  const [held, setHeld] = useState<TrackerId | null>(initialOpen);
  const trackers = sortTrackers(useTrackers(bot.id), held);
  const toggle = (id: TrackerId, attention: boolean) => {
    const opening = open !== id;
    setOpen(opening ? id : null);
    setHeld(opening && attention ? id : null);
  };
  const [starting, setStarting] = useState<"watch" | "goal" | null>(null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-64 flex-1 text-ink-soft text-sm">{words.intro(bot.name)}</p>
          {main && (
            <div className="flex flex-wrap gap-2">
              <Button icon={Plus} onClick={() => setStarting("watch")}>
                {words.newWatch}
              </Button>
              <Button icon={Target} onClick={() => setStarting("goal")}>
                {words.newGoal}
              </Button>
            </div>
          )}
        </div>
        {trackers.length === 0 ? (
          <div className="rounded-2xl border border-line border-dashed">
            <EmptyState
              bot={bot}
              icon={Eye}
              title={words.emptyTitle}
              body={words.emptyBody(bot.name)}
            />
            {main ? (
              // They look like suggestions, so each one starts what it says.
              <ul className="mx-auto mb-8 flex max-w-md flex-wrap justify-center gap-2 px-4">
                {words.examples.map((example, index) => (
                  <li key={example}>
                    <button
                      type="button"
                      // The last example is the goal (see the words).
                      onClick={() =>
                        setStarting(index === words.examples.length - 1 ? "goal" : "watch")
                      }
                      className="inline-flex min-h-8 items-center rounded-full bg-bubble px-3 py-1 text-left text-sm transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.97]"
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="mx-auto mb-8 flex max-w-sm list-disc flex-col gap-1 pl-5 text-muted text-sm">
                {words.examples.map((example) => (
                  <li key={example}>{example}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <ul aria-label={words.listLabel} className="flex flex-col gap-2">
            {trackers.map((tracker) => (
              <TrackerRow
                key={tracker.id}
                tracker={tracker}
                bot={bot}
                open={open === tracker.id}
                onToggle={() => toggle(tracker.id, tracker.attention)}
                onChat={onChat}
              />
            ))}
          </ul>
        )}
      </div>
      {starting && (
        <NewTrackerDialog
          bot={bot}
          kind={starting}
          onClose={() => setStarting(null)}
          onSent={onChat}
        />
      )}
    </div>
  );
}

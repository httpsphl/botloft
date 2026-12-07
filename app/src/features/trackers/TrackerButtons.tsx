// What the owner can do with a followed thing (spec 49.4): check now, pause
// or take up again, edit, end, take off the list, talk about it. Each button
// waits while its call runs, and a failure shows the app's usual toast.

import { MessageCircle, Pause, Pencil, Play, RotateCw, Square, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Routine, Tracker } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { attempt, notify } from "../../ui/toast";
import { RoutineDialog } from "../routines/RoutineDialog";
import { useTrackerActions } from "./actions";
import { TRACKERS_PER_BOT, useOpenTrackerCount } from "./selectors";

export function TrackerButtons({
  tracker,
  routine,
  bot,
  onChat,
}: {
  tracker: Tracker;
  /** The routine that checks it; not there once it is ended. */
  routine: Routine | undefined;
  bot: Bot;
  onChat(): void;
}) {
  const words = useT().trackers.actions;
  const actions = useTrackerActions();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"edit" | "remove" | null>(null);
  const done = tracker.state === "done";
  // Taking one up again counts in the limit; the daemon would refuse it.
  const full = useOpenTrackerCount(bot.id) >= TRACKERS_PER_BOT && done;

  const run = async (failed: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await attempt(failed, action);
    } finally {
      setBusy(false);
    }
  };
  // The check runs in the chat; a word here says the click was heard.
  const checkNow = () =>
    run(words.failed.checkNow, async () => {
      const run = await actions.runNow(tracker.routineId);
      // A check still running, or an agent on hold: nothing new started.
      if (run.status !== "skipped") {
        notify(words.checkStarted(bot.name));
      } else {
        notify(run.reason === "overlap" ? words.checking(bot.name) : words.notStarted);
      }
    });
  const box = useRef<HTMLDivElement>(null);
  const setState = async (state: "active" | "paused" | "done") => {
    await run(words.failed.state, () => actions.setState(tracker.id, state));
    // The pressed button is replaced or gone: keep the keyboard on this row.
    box.current?.closest("li")?.querySelector<HTMLElement>("button[aria-expanded]")?.focus();
  };

  return (
    <div ref={box} className="flex flex-wrap gap-2">
      {routine && !done && (
        <Button size="sm" icon={RotateCw} disabled={busy} onClick={checkNow}>
          {words.checkNow}
        </Button>
      )}
      {tracker.state === "active" && (
        <Button size="sm" icon={Pause} disabled={busy} onClick={() => setState("paused")}>
          {words.pause}
        </Button>
      )}
      {tracker.state !== "active" && (
        <Button size="sm" icon={Play} disabled={busy || full} onClick={() => setState("active")}>
          {words.resume}
        </Button>
      )}
      {routine && (
        <Button size="sm" icon={Pencil} disabled={busy} onClick={() => setDialog("edit")}>
          {words.edit}
        </Button>
      )}
      {!done && (
        <Button size="sm" icon={Square} disabled={busy} onClick={() => setState("done")}>
          {words.end}
        </Button>
      )}
      {done && (
        <Button size="sm" icon={Trash2} disabled={busy} onClick={() => setDialog("remove")}>
          {words.remove}
        </Button>
      )}
      <Button size="sm" icon={MessageCircle} onClick={onChat}>
        {words.talk}
      </Button>
      {full && (
        <p className="basis-full text-muted text-xs">{words.full(bot.name, TRACKERS_PER_BOT)}</p>
      )}
      {dialog === "edit" && routine && (
        <RoutineDialog bot={bot} routine={routine} onClose={() => setDialog(null)} />
      )}
      {dialog === "remove" && (
        <Confirm
          title={words.removeTitle(tracker.title)}
          confirmLabel={words.remove}
          onClose={() => setDialog(null)}
          onConfirm={() => attempt(words.failed.remove, () => actions.archive(tracker.id))}
        >
          {words.removeBody}
        </Confirm>
      )}
    </div>
  );
}

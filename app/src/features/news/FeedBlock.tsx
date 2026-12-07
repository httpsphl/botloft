// The top of the main assistant's News tab (spec 49.5): a quiet card to ask
// for news, or, once there is a news routine, when it writes and what the
// owner asked, with the ways to turn it off, change it and write now.

import { Newspaper, Pencil, RotateCw } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Routine } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Switch } from "../../ui/Switch";
import { attempt, notify } from "../../ui/toast";
import { describeSchedule, nextText, systemZone } from "../routines/describe";
import { RoutineDialog } from "../routines/RoutineDialog";
import { useNewsActions } from "./actions";
import { FeedDialog } from "./FeedDialog";
import { useFeed } from "./selectors";

/** A request this long starts folded. */
const FOLD_AT = 220;

export function FeedBlock({ bot }: { bot: Bot }) {
  const { routine, known } = useFeed(bot.id);
  // Started from the dialog: the keyboard goes on from the new block's switch.
  const [started, setStarted] = useState(false);
  if (!known) {
    return null;
  }
  return routine ? (
    <Writing
      bot={bot}
      routine={routine}
      focusSwitch={started}
      onFocused={() => setStarted(false)}
    />
  ) : (
    <Ask bot={bot} onStarted={() => setStarted(true)} />
  );
}

function Ask({ bot, onStarted }: { bot: Bot; onStarted(): void }) {
  const words = useT().news.feed.ask;
  const [open, setOpen] = useState(false);
  return (
    <section aria-label={words.title} className="flex items-start gap-3 rounded-2xl bg-bubble p-4">
      <Newspaper aria-hidden size={20} className="mt-0.5 shrink-0 text-muted" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <h2 className="font-semibold text-sm">{words.title}</h2>
          <p className="text-ink-soft text-sm">{words.body(bot.name)}</p>
        </div>
        <div>
          <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
            {words.button}
          </Button>
        </div>
      </div>
      {open && <FeedDialog bot={bot} onStarted={onStarted} onClose={() => setOpen(false)} />}
    </section>
  );
}

function Writing({
  bot,
  routine,
  focusSwitch,
  onFocused,
}: {
  bot: Bot;
  routine: Routine;
  /** Just started from the dialog: the switch takes the keyboard. */
  focusSwitch: boolean;
  onFocused(): void;
}) {
  const t = useT();
  const words = t.news.feed.block;
  const failed = t.news.failed;
  const actions = useNewsActions();
  const switchId = useId();
  useEffect(() => {
    if (focusSwitch) {
      document.getElementById(switchId)?.focus();
      onFocused();
    }
  }, [focusSwitch, switchId, onFocused]);
  const [busy, setBusy] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const [editing, setEditing] = useState(false);
  const long = routine.prompt.length > FOLD_AT;
  const next =
    routine.enabled && routine.nextRunAt !== null
      ? nextText(routine.nextRunAt, routine.timezone || systemZone(), t.routines)
      : null;

  const run = async (what: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await attempt(what, action);
    } finally {
      setBusy(false);
    }
  };
  const writeNow = () =>
    run(failed.writeNow, async () => {
      const started = await actions.runNow(routine.id);
      if (started.status !== "skipped") {
        notify(words.started(bot.name));
      } else {
        notify(started.reason === "overlap" ? words.writing(bot.name) : words.notStarted);
      }
    });

  return (
    <section
      aria-label={words.label(bot.name)}
      className="flex flex-col gap-3 rounded-2xl bg-bubble p-4"
    >
      <div className="flex items-start gap-3">
        <Newspaper aria-hidden size={20} className="mt-0.5 shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-sm">{words.label(bot.name)}</h2>
          <p className="text-ink-soft text-sm">
            {words.when(describeSchedule(routine.schedule, t.routines.when))}
            {routine.enabled ? next && ` · ${words.next(next)}` : ` · ${words.off}`}
          </p>
        </div>
        <Switch
          id={switchId}
          label={words.switchLabel}
          checked={routine.enabled}
          disabled={busy}
          onChange={(enabled) =>
            run(failed.feedSwitch, () => actions.setFeedEnabled(routine.id, enabled))
          }
        />
      </div>
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="font-medium text-ink-soft text-xs">{words.request}</span>
        <span
          className={long && !unfolded ? "line-clamp-3 whitespace-pre-wrap" : "whitespace-pre-wrap"}
        >
          {routine.prompt}
        </span>
        {long && (
          <button
            type="button"
            aria-expanded={unfolded}
            onClick={() => setUnfolded((now) => !now)}
            className="self-start text-muted text-xs hover:text-ink"
          >
            {unfolded ? words.less : words.more}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={RotateCw} disabled={busy} onClick={writeNow}>
          {words.writeNow}
        </Button>
        <Button size="sm" icon={Pencil} onClick={() => setEditing(true)}>
          {words.change}
        </Button>
      </div>
      {editing && (
        <RoutineDialog bot={bot} routine={routine} repeating onClose={() => setEditing(false)} />
      )}
    </section>
  );
}

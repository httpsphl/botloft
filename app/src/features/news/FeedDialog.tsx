// Asking the main assistant for news (spec 49.5): what the owner wants to
// see and at what time, every day. The request starts as a sensible text in
// their language; they change it as they like.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { TextArea } from "../../ui/Field";
import { attempt } from "../../ui/toast";
import { DEFAULT_NEWS_TIME, useNewsActions } from "./actions";

export function FeedDialog({
  bot,
  onStarted,
  onClose,
}: {
  bot: Bot;
  /** The routine is there now. */
  onStarted(): void;
  onClose(): void;
}) {
  const t = useT().news;
  const words = t.feed.dialog;
  const actions = useNewsActions();
  const [prompt, setPrompt] = useState<string>(words.request);
  const [time, setTime] = useState(DEFAULT_NEWS_TIME);
  const [busy, setBusy] = useState(false);
  const ready = prompt.trim() !== "" && time !== "";
  // While the request goes out the dialog stays: closing it would not stop it.
  const close = () => {
    if (!busy) {
      onClose();
    }
  };

  const start = async () => {
    setBusy(true);
    const started = await attempt(t.failed.feedStart, () =>
      actions.startFeed({ botId: bot.id, name: t.feed.routineName, prompt: prompt.trim(), time }),
    );
    setBusy(false);
    if (started) {
      onStarted();
      onClose();
    }
  };

  return (
    <Dialog
      title={words.title}
      onClose={close}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            {words.cancel}
          </Button>
          <Button variant="primary" disabled={!ready || busy} onClick={start}>
            {words.start}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-ink-soft leading-relaxed">{words.intro(bot.name)}</p>
        <TextArea
          label={words.requestLabel}
          rows={5}
          autoFocus
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
        <label className="flex items-center gap-2">
          <span className="text-ink-soft">{words.timeLabel}</span>
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className="h-8 rounded-lg border border-field-line bg-panel px-2 text-ink outline-none focus:border-accent"
          />
        </label>
        <p className="text-muted text-xs">{words.usage(bot.name)}</p>
      </div>
    </Dialog>
  );
}

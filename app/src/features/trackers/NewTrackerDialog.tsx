// Starting to follow something, or a goal (spec 49.4): the owner says what in
// a line, and it goes to the agent's chat as a first message. The agent
// settles the details there and asks for approval; the thing appears in the
// list once the owner agrees.

import { type FormEvent, useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import { attempt } from "../../ui/toast";

export function NewTrackerDialog({
  bot,
  kind,
  onClose,
  onSent,
}: {
  bot: Bot;
  kind: "watch" | "goal";
  onClose(): void;
  /** The message is in the chat now. */
  onSent(): void;
}) {
  const t = useT();
  const words = t.trackers.start;
  const text = words[kind];
  const api = useApi();
  const [what, setWhat] = useState("");
  const [sending, setSending] = useState(false);
  const ready = what.trim() !== "";

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready || sending) {
      return;
    }
    setSending(true);
    const sent = await attempt(words.sendFailed(bot.name), () =>
      api.call("messages.send", { botId: bot.id, body: text.phrase(what.trim()) }),
    );
    setSending(false);
    if (sent) {
      onClose();
      onSent();
    }
  };

  return (
    <Dialog
      title={text.title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" disabled={!ready || sending} onClick={() => send()}>
            {text.go(bot.name)}
          </Button>
        </>
      }
    >
      <form onSubmit={send} className="flex flex-col gap-3 text-sm">
        <p className="text-ink-soft leading-relaxed">{text.explain(bot.name)}</p>
        <TextField
          label={text.field}
          value={what}
          required
          placeholder={text.placeholder}
          onChange={(event) => setWhat(event.target.value)}
        />
      </form>
    </Dialog>
  );
}

// One idea, before it starts (spec 49.3): what it is, how it goes and what
// the assistant uses for it. "Let's go" writes the idea in the chat as the
// owner's message; nothing else happens until the assistant has asked.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { attempt } from "../../ui/toast";
import { useOpenMain } from "../conversations/useOpenMain";
import { type IdeaId, ideaOf, startOf } from "./ideas";

const noop = () => {};

export function IdeaDialog({
  bot,
  id,
  onClose,
  onSent,
}: {
  bot: Bot;
  id: IdeaId;
  onClose(): void;
  /** The idea is in the chat now. */
  onSent?(): void;
}) {
  const t = useT();
  const words = t.ideas;
  const api = useApi();
  const openMain = useOpenMain(bot.id);
  const [sending, setSending] = useState(false);
  const idea = ideaOf(id);
  const text = words.items[id];
  const Icon = idea.icon;

  const go = async () => {
    setSending(true);
    const sent = await attempt(words.sendFailed, () =>
      api.call("messages.send", { botId: bot.id, body: startOf(words, id) }),
    );
    setSending(false);
    if (sent) {
      // An idea has no subject: it went to the main conversation, opened
      // with it (from the chat of another conversation too).
      openMain();
      onClose();
      onSent?.();
    }
  };

  return (
    <Dialog
      title={text.title}
      // Not while sending: the message goes anyway and the chat would switch.
      onClose={sending ? noop : onClose}
      footer={
        <>
          <Button disabled={sending} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" disabled={sending} onClick={go}>
            {words.go}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="flex items-start gap-3 text-ink-soft leading-relaxed">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-bubble text-ink">
            <Icon aria-hidden size={18} strokeWidth={1.8} />
          </span>
          <span>{text.how}</span>
        </p>
        <p className="text-ink-soft leading-relaxed">
          <span className="font-medium text-ink">{words.kinds[idea.kind].tag}.</span>{" "}
          {words.kinds[idea.kind].how}
        </p>
        {idea.needs.length > 0 && (
          <p className="text-muted leading-relaxed">
            {words.uses}: {idea.needs.map((need) => words.needs[need]).join("; ")}.
          </p>
        )}
      </div>
    </Dialog>
  );
}

// Under the agent's last reply, what it asked there as buttons: the choices
// it wrote, or yes and no. One click answers (spec 23.6).

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot, ChatItem } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { QuestionOptions } from "../questions/QuestionOptions";
import type { Row } from "./rows";
import { useSeatParam } from "./seat";
import { asksYesOrNo, replyChoices } from "./writtenChoices";

/** What a reply asks: `choices` is empty for a yes or no. */
export interface Asked {
  item: ChatItem;
  choices: string[];
}

/**
 * The reply that waits for a click: the last one of a turn that ended, with
 * nothing said since and no question card beside it.
 */
export function askedAt(tail: Row | undefined): Asked | null {
  if (tail?.kind !== "run" || tail.items.at(-1)?.body.kind !== "turn") {
    return null;
  }
  const card = tail.items.some(
    (item) => item.body.kind === "question" && item.body.question.status === "open",
  );
  const item = tail.items.filter((each) => each.body.kind === "reply").at(-1);
  if (card || item?.body.kind !== "reply") {
    return null;
  }
  const choices = replyChoices(item.body.text);
  return choices.length > 0 || asksYesOrNo(item.body.text) ? { item, choices } : null;
}

export function ReplyChoices({
  bot,
  asked: { item, choices },
  onSent,
}: {
  bot: Bot;
  asked: Asked;
  onSent(): void;
}) {
  const t = useT().chat.reply;
  const api = useApi();
  const seat = useSeatParam();
  const [busy, setBusy] = useState(false);

  const send = async (body: string) => {
    setBusy(true);
    const sent = await attempt(t.choiceFailed, () =>
      api.call("messages.send", { botId: bot.id, ...seat, body, replyTo: item.id }),
    );
    setBusy(false);
    if (sent) {
      onSent();
    }
  };
  return (
    <li className="flex animate-rise flex-col gap-1.5 pr-4 @md/chat:pr-14 @3xl/chat:pr-32">
      {choices.length > 0 ? (
        <QuestionOptions
          label={t.choices}
          options={choices}
          by={bot.name}
          disabled={busy}
          onPick={(choice) => void send(choice)}
        />
      ) : (
        <fieldset aria-label={t.choices} className="flex gap-2">
          {[t.yes, t.no].map((word) => (
            <Button key={word} disabled={busy} className="min-w-20" onClick={() => void send(word)}>
              {word}
            </Button>
          ))}
        </fieldset>
      )}
    </li>
  );
}

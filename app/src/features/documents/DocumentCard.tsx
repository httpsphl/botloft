// A document in the chat (spec 48.5): a compact card with its kind, title
// and summary that opens it in the reading panel. A click anywhere on the
// card opens it too (its button stretches over the card). Once the owner
// answered the version on screen, the card says what they chose.

import { ArrowUpRight } from "lucide-react";
import { useT } from "../../i18n";
import { clock } from "../../lib/format";
import type { CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { IconBadge } from "../../ui/ChatCard";
import { TONES } from "../../ui/tone";
import { CardAnswerLine } from "../cards/CardAnswerLine";
import { asksForAnswer, KINDS } from "./kinds";

export function DocumentCard({
  item,
  card,
  document,
  bot,
  open,
}: {
  item: ChatItem;
  card: CardItem;
  document: CardDocument;
  bot: string;
  open(item: ChatItem): void;
}) {
  const t = useT();
  const words = t.documents;
  const kind = KINDS[document.kind];
  const answer = card.answer?.version === card.version ? card.answer : null;
  const waiting = answer === null && asksForAnswer(card);

  return (
    <section
      aria-label={words.label(bot, card.title)}
      data-kind={document.kind}
      className="relative my-1 flex w-full max-w-[34rem] flex-col overflow-hidden rounded-bubble bg-bubble transition-colors hover:bg-sunken"
    >
      <div className="flex flex-col gap-2 px-4 pt-3.5 pb-3">
        <div className="flex items-center gap-2.5">
          <IconBadge icon={kind.icon} tone={kind.tone} />
          <span
            className={`font-semibold text-xs uppercase tracking-wide ${TONES[kind.tone].text}`}
          >
            {words.kinds[document.kind]}
          </span>
          <span className="min-w-0 flex-1" />
          {card.version > 1 && (
            <span className="shrink-0 text-muted text-xs">
              {t.agentCards.updated(clock(item.updatedAt))}
            </span>
          )}
        </div>
        <h3 className="font-semibold text-[15px] text-ink leading-snug">{card.title}</h3>
        <p className="line-clamp-3 text-ink-soft text-sm">{document.summary}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3.5">
        <Button
          size="sm"
          variant="primary"
          icon={ArrowUpRight}
          onClick={() => open(item)}
          className="after:absolute after:inset-0 after:content-['']"
        >
          {words.open}
        </Button>
        {waiting && <Badge tone="warn">{words.awaiting}</Badge>}
      </div>
      {answer && <CardAnswerLine answer={answer} bot={bot} />}
    </section>
  );
}

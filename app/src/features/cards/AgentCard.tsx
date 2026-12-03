// A card an agent showed in its chat (spec 8.11): the title, the blocks top
// to bottom and, once the owner answered this version, what they chose. A
// button or the form answers only the version on screen; the agent shows
// the card again to ask once more. A document (spec 48) shows this way,
// with its kind and summary, where there is no reading panel.

import { LayoutDashboard } from "lucide-react";
import { useT } from "../../i18n";
import { clock } from "../../lib/format";
import type { BotId, CardItem, ChatItemId } from "../../lib/protocol.gen";
import { IconBadge } from "../../ui/ChatCard";
import { KINDS } from "../documents/kinds";
import { CardAnswerLine } from "./CardAnswerLine";
import { CardBlockView } from "./CardBlockView";
import { ImageSource } from "./imageSource";
import { useCardAct } from "./useCardAct";
import { useImageReader } from "./useImageReader";

export function AgentCard({
  id,
  botId,
  card,
  bot,
  updatedAt,
}: {
  id: ChatItemId;
  botId: BotId;
  card: CardItem;
  bot: string;
  updatedAt: number;
}) {
  const pictures = useImageReader(botId);
  const t = useT();
  const { busy, act, answer } = useCardAct(id, card);
  const kind = card.document ? KINDS[card.document.kind] : null;

  return (
    <section
      aria-label={
        card.document ? t.documents.label(bot, card.title) : t.agentCards.label(bot, card.title)
      }
      className="my-1 flex w-full max-w-[44rem] flex-col overflow-hidden rounded-bubble bg-bubble"
    >
      <header className="flex items-center gap-2.5 px-4 pt-3.5">
        <IconBadge icon={kind?.icon ?? LayoutDashboard} tone={kind?.tone ?? "accent"} />
        <h3 className="min-w-0 flex-1 font-semibold text-sm">{card.title}</h3>
        {card.version > 1 && (
          <span className="shrink-0 text-muted text-xs">
            {t.agentCards.updated(clock(updatedAt))}
          </span>
        )}
      </header>
      <ImageSource.Provider value={pictures}>
        <div className="flex min-w-0 flex-col gap-3 px-4 py-3" data-selectable>
          {card.document && <p className="text-ink-soft text-sm">{card.document.summary}</p>}
          {card.blocks.map((block, at) => (
            <CardBlockView
              // The blocks only change all together, as a new version.
              // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no ids
              key={`${card.version}-${at}`}
              block={block}
              disabled={busy || answer !== null}
              chosen={answer?.button ?? null}
              act={act}
            />
          ))}
        </div>
      </ImageSource.Provider>
      {answer && <CardAnswerLine answer={answer} bot={bot} />}
    </section>
  );
}

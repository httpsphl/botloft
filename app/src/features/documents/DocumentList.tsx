// A bot's documents in the document panel (spec 48.5), newest first: the
// kind, the title, the summary and when it changed; the ones still waiting
// for the owner's answer say so. A click opens one.

import { BookOpenText } from "lucide-react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Bot, ChatItem } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { Callout } from "../../ui/Callout";
import { IconBadge } from "../../ui/ChatCard";
import { EmptyState } from "../../ui/EmptyState";
import { TONES } from "../../ui/tone";
import { asksForAnswer, KINDS } from "./kinds";
import { useDocuments } from "./useDocuments";

export function DocumentList({ bot, onOpen }: { bot: Bot; onOpen(item: ChatItem): void }) {
  const t = useT().documents;
  const { items, loading, error } = useDocuments(bot.id);

  if (error && items.length === 0) {
    return (
      <div className="p-4">
        <Callout tone="danger" title={t.loadFailed}>
          {error}
        </Callout>
      </div>
    );
  }
  if (!loading && items.length === 0) {
    return (
      <div className="p-4">
        <EmptyState
          framed
          bot={bot}
          icon={BookOpenText}
          title={t.empty(bot.name)}
          body={t.emptyHint}
        />
      </div>
    );
  }
  return (
    <ul
      aria-label={t.heading}
      className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3"
    >
      {items.map((item) => {
        const card = item.body.kind === "card" ? item.body : null;
        const doc = card?.document;
        if (!card || !doc) {
          return null;
        }
        const kind = KINDS[doc.kind];
        const waiting = card.answer?.version !== card.version && asksForAnswer(card);
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-sunken"
            >
              <IconBadge icon={kind.icon} tone={kind.tone} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold text-ink text-sm leading-snug">{card.title}</span>
                <span className="line-clamp-2 text-ink-soft text-xs">{doc.summary}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted text-xs">
                  <span className={`font-medium ${TONES[kind.tone].text}`}>
                    {t.kinds[doc.kind]}
                  </span>
                  <span aria-hidden>·</span>
                  <span>{when(item.updatedAt)}</span>
                  {waiting && <Badge tone="warn">{t.awaiting}</Badge>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Something of the library, open in the page (spec 51): the file as the
// files panel shows it, or the document as its panel does, with a way back
// to the list and to the conversation it came from.

import { ArrowLeft, MessageCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { TONES } from "../../ui/tone";
import { DocumentBody } from "../documents/DocumentBody";
import { KINDS } from "../documents/kinds";
import { SaveDocument } from "../documents/SaveDocument";
import { FilePreview } from "../files/FilePreview";
import type { DocumentEntry, Entry } from "./entries";

export function LibraryReader({ entry, onBack }: { entry: Entry; onBack(): void }) {
  const t = useT();
  const selectBot = useApp((state) => state.selectBot);
  const page = useRef<HTMLElement>(null);
  // The line that opened it is hidden now: the keyboard starts here.
  useEffect(() => page.current?.focus(), []);
  return (
    <section
      ref={page}
      tabIndex={-1}
      aria-label={entry.title}
      className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col pt-4 outline-none"
    >
      {entry.kind === "document" ? (
        <DocumentReader entry={entry} onBack={onBack} />
      ) : (
        <FilePreview
          bot={entry.bot}
          file={entry.file}
          back={t.library.back}
          onBack={onBack}
          actions={
            // What nobody is known to have made has no conversation to show.
            entry.own && (
              <Button size="sm" icon={MessageCircle} onClick={() => selectBot(entry.bot.id)}>
                {t.library.openChat}
              </Button>
            )
          }
        />
      )}
    </section>
  );
}

function DocumentReader({
  entry: { item, card, doc, bot },
  onBack,
}: {
  entry: DocumentEntry;
  onBack(): void;
}) {
  const t = useT();
  const openAt = useApp((state) => state.openAt);
  const kind = KINDS[doc.kind];
  const Icon = kind.icon;
  const name = t.documents.kinds[doc.kind];
  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-2 px-2 pb-1">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>
          {t.library.back}
        </Button>
        <span className="min-w-0 flex-1" />
        <Icon aria-hidden size={15} className={TONES[kind.tone].text} />
        <span className={`mr-2 font-medium text-xs ${TONES[kind.tone].word}`}>{name}</span>
        <Button
          size="sm"
          icon={MessageCircle}
          onClick={() => openAt(item.botId, item.id, item.conversationId)}
        >
          {t.library.openChat}
        </Button>
        <SaveDocument saved={{ item, card, doc, bot: bot.name, fallback: name }} />
      </header>
      <DocumentBody item={item} card={card} doc={doc} bot={bot} />
    </>
  );
}

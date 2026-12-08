// A document an agent showed, on the phone (spec 48.4): its kind, title and
// summary as a card, and the rest, as markdown, opened below on a tap. Its
// buttons, options and form come last, to answer it here (spec 28.12).

import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useState } from "react";
import { KINDS } from "../features/documents/kinds";
import { useT } from "../i18n";
import type { PhoneDocument } from "../lib/protocol.gen";
import { IconBadge } from "../ui/ChatCard";
import { TONES } from "../ui/tone";
import { PhoneMarkdown } from "./parts";

/**
 * The document's markdown without its title and summary, which the card
 * shows: the daemon starts it with them (`cards::as_markdown`).
 */
export function documentBody(text: string, doc: PhoneDocument): string {
  const head = `**${doc.title}**\n\n_${doc.summary}_`;
  return text.startsWith(head) ? text.slice(head.length).trimStart() : text;
}

export function DocumentReply({
  text,
  cut,
  doc,
  children,
}: {
  text: string;
  cut: boolean;
  doc: PhoneDocument;
  /** What can be answered on it. */
  children?: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const kind = KINDS[doc.kind];
  const body = documentBody(text, doc);
  return (
    <section
      aria-label={doc.title}
      className="flex w-full flex-col gap-2 self-start rounded-bubble bg-bubble px-4 py-3"
    >
      <div className="flex items-center gap-2.5">
        <IconBadge icon={kind.icon} tone={kind.tone} />
        <span className={`font-semibold text-xs uppercase tracking-wide ${TONES[kind.tone].text}`}>
          {t.documents.kinds[doc.kind]}
        </span>
      </div>
      <h3 className="font-semibold text-base leading-snug">{doc.title}</h3>
      <p className="text-ink-soft text-sm">{doc.summary}</p>
      {open && body !== "" && (
        <div className="border-line border-t pt-2">
          <PhoneMarkdown>{body}</PhoneMarkdown>
          {cut && <p className="text-muted text-xs">{t.phone.chats.cut}</p>}
        </div>
      )}
      {body !== "" && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 self-start font-medium text-sm text-work"
        >
          {open ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
          {open ? t.phone.chats.documentClose : t.phone.chats.documentOpen}
        </button>
      )}
      {children}
    </section>
  );
}

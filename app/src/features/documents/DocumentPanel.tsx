// The reading panel beside a bot's chat (spec 48.5): one document, with its
// kind and the buttons to widen and close it on top.

import { Maximize2, Minimize2, X } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot, ChatItem } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { SidePanel } from "../../ui/SidePanel";
import { TONES } from "../../ui/tone";
import { DocumentBody } from "./DocumentBody";
import { KINDS } from "./kinds";
import { SaveDocument } from "./SaveDocument";

export function DocumentPanel({
  bot,
  item,
  onClose,
}: {
  bot: Bot;
  item: ChatItem;
  onClose(): void;
}) {
  const t = useT().documents;
  const [wide, setWide] = useState(false);
  const card = item.body.kind === "card" ? item.body : null;
  const doc = card?.document;
  if (!card || !doc) {
    return null;
  }
  const kind = KINDS[doc.kind];
  const Icon = kind.icon;
  return (
    <SidePanel label={t.panel(bot.name)} name="document" defaultWidth={600} expanded={wide}>
      <header className="flex h-11 shrink-0 items-center gap-2 pr-1.5 pl-4">
        <Icon aria-hidden size={15} className={TONES[kind.tone].text} />
        <h2 className={`font-semibold text-xs uppercase tracking-wide ${TONES[kind.tone].text}`}>
          {t.kinds[doc.kind]}
        </h2>
        <span className="min-w-0 flex-1" />
        <SaveDocument saved={{ item, card, doc, bot: bot.name, fallback: t.kinds[doc.kind] }} />
        <Button
          variant="ghost"
          size="sm"
          icon={wide ? Minimize2 : Maximize2}
          label={wide ? t.narrow : t.wide}
          aria-pressed={wide}
          onClick={() => setWide(!wide)}
        />
        <Button variant="ghost" size="sm" icon={X} label={t.close} onClick={onClose} />
      </header>
      <DocumentBody item={item} card={card} doc={doc} bot={bot} />
    </SidePanel>
  );
}

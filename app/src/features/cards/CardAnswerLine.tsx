// What the owner answered on a card or document's version (spec 8.11):
// the button or option they chose, or that they sent the form, and when.

import { Check } from "lucide-react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { CardAnswer } from "../../lib/protocol.gen";

export function CardAnswerLine({
  answer,
  bot,
  at = when,
}: {
  answer: CardAnswer;
  bot: string;
  /** How the time reads; a saved document gives the whole date (spec 48.6). */
  at?: ((ms: number) => string) | undefined;
}) {
  const t = useT().agentCards;
  return (
    <footer className="flex items-center gap-2 border-line border-t px-4 py-2.5 text-sm">
      <Check aria-hidden size={14} className="shrink-0 text-ok" />
      <span className="min-w-0 flex-1">
        {answer.button !== null ? t.pressed(answer.text) : t.sent}
      </span>
      <time
        className="shrink-0 text-muted text-xs"
        dateTime={new Date(answer.at).toISOString()}
        title={t.waiting(bot)}
      >
        {(at ?? when)(answer.at)}
      </time>
    </footer>
  );
}

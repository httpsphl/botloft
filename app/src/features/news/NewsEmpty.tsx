// A News tab with nothing in it (spec 49.5): what will show up here, in
// three short cards.

import { Lightbulb, RefreshCw, Sparkles } from "lucide-react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { EmptyState } from "../../ui/EmptyState";

export function NewsEmpty({ bot }: { bot: Bot }) {
  const words = useT().news.empty;
  const cards = [
    {
      icon: Sparkles,
      ...words.found,
      title: words.found.title(bot.name),
      body: words.found.body(bot.name),
    },
    { icon: RefreshCw, ...words.changed, body: words.changed.body(bot.name) },
    { icon: Lightbulb, ...words.suggestions },
  ];
  return (
    <div className="rounded-2xl border border-line border-dashed">
      <EmptyState bot={bot} title={words.title} body={words.body(bot.name)} />
      <ul className="mx-auto mb-8 grid max-w-3xl gap-2 px-4 sm:grid-cols-3">
        {cards.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex flex-col gap-1 rounded-2xl bg-bubble px-4 py-3">
            <Icon aria-hidden size={18} strokeWidth={1.8} className="text-ink-soft" />
            <span className="font-medium text-sm">{title}</span>
            <span className="text-ink-soft text-sm leading-snug">{body}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

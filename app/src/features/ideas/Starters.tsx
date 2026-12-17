// Four ideas in an assistant's empty chat (spec 49.3), so the first message
// is not a blank page. Each opens the same dialog as the Ideas tab.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { IdeaDialog } from "./IdeaDialog";
import { type IdeaId, ideaOf, STARTERS } from "./ideas";

export function Starters({ bot }: { bot: Bot }) {
  const words = useT().ideas;
  const [open, setOpen] = useState<IdeaId | null>(null);
  return (
    <section aria-label={words.suggestions} className="flex flex-col items-center gap-2 pt-2">
      <h2 className="text-muted text-xs">{words.suggestions}</h2>
      <ul className="flex max-w-xl flex-wrap justify-center gap-2">
        {STARTERS.map((id) => {
          const Icon = ideaOf(id).icon;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => setOpen(id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-bubble px-3 text-sm transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-[0.97]"
              >
                <Icon aria-hidden size={14} strokeWidth={1.8} className="text-ink-soft" />
                {words.items[id].title}
              </button>
            </li>
          );
        })}
      </ul>
      {open && <IdeaDialog bot={bot} id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

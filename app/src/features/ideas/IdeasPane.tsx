// The Ideas tab of the main assistant (spec 49.3): the catalog in groups.
// Choosing one opens it; from there it goes to the chat.

import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { IdeaDialog } from "./IdeaDialog";
import { GROUPS, IDEAS, type Idea, type IdeaId } from "./ideas";

/** One idea as a button: its icon, what it is, how it goes and its kind. */
export function IdeaButton({ idea, onOpen }: { idea: Idea; onOpen(id: IdeaId): void }) {
  const words = useT().ideas;
  const text = words.items[idea.id];
  const Icon = idea.icon;
  return (
    <button
      type="button"
      onClick={() => onOpen(idea.id)}
      className="flex h-full w-full items-start gap-3 rounded-2xl bg-bubble px-4 py-3 text-left transition-[background-color,transform] duration-150 hover:bg-line active:scale-[0.99]"
    >
      <Icon aria-hidden size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-ink-soft" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{text.title}</span>
        <span className="text-ink-soft text-sm leading-snug">{text.how}</span>
        <span className="pt-0.5 text-muted text-xs">{words.kinds[idea.kind].tag}</span>
      </span>
    </button>
  );
}

export function IdeasPane({ bot, onSent }: { bot: Bot; onSent(): void }) {
  const words = useT().ideas;
  const [open, setOpen] = useState<IdeaId | null>(null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <p className="text-ink-soft text-sm">{words.intro}</p>
        {GROUPS.map((group) => (
          <section key={group} aria-label={words.groups[group]} className="flex flex-col gap-2">
            <h2 className="font-semibold text-sm">{words.groups[group]}</h2>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {IDEAS.filter((idea) => idea.group === group).map((idea) => (
                <li key={idea.id}>
                  <IdeaButton idea={idea} onOpen={setOpen} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {open && <IdeaDialog bot={bot} id={open} onClose={() => setOpen(null)} onSent={onSent} />}
    </div>
  );
}

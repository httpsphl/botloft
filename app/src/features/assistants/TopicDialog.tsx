// A new conversation with the main assistant (spec 49.9): by subject, or a
// blank one. A subject that already has its conversation opens it.

import { MessageSquarePlus } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Conversation } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Dialog } from "../../ui/Dialog";
import { attempt } from "../../ui/toast";
import { TOPICS, type TopicId } from "./topics";
import { useIsMain } from "./useMain";

const NONE: Conversation[] = [];
const choice =
  "flex w-full items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-left hover:bg-sunken disabled:opacity-60";

/**
 * Starting a conversation with `bot`: at once, or for the main assistant
 * after choosing its subject. `dialog` goes somewhere in what is drawn.
 */
export function useStartConversation(bot: Bot): { start(): Promise<void>; dialog: ReactNode } {
  const newFailed = useT().conversations.newFailed;
  const main = useIsMain(bot.id);
  const newConversation = useApp((state) => state.newConversation);
  const [choosing, setChoosing] = useState(false);
  // Two quick clicks must not make two conversations.
  const making = useRef(false);
  const start = async () => {
    if (main) {
      setChoosing(true);
      return;
    }
    if (making.current) {
      return;
    }
    making.current = true;
    try {
      await attempt(newFailed, () => newConversation(bot.id));
    } finally {
      making.current = false;
    }
  };
  return {
    start,
    dialog: choosing ? <TopicDialog bot={bot} onClose={() => setChoosing(false)} /> : null,
  };
}

function TopicDialog({ bot, onClose }: { bot: Bot; onClose(): void }) {
  const t = useT();
  const words = t.assistants.topics;
  const list = useApp((state) => state.conversations[bot.id] ?? NONE);
  const newConversation = useApp((state) => state.newConversation);
  const openConversation = useApp((state) => state.openConversation);
  const [busy, setBusy] = useState(false);

  const open = async (topic: TopicId | null) => {
    const title = topic ? words.list[topic].title : undefined;
    const there = title ? list.find((each) => !each.main && each.title === title) : undefined;
    if (there) {
      openConversation(bot.id, there.id);
      onClose();
      return;
    }
    setBusy(true);
    const made = await attempt(t.conversations.newFailed, () => newConversation(bot.id, title));
    setBusy(false);
    if (made) {
      onClose();
    }
  };

  return (
    <Dialog title={words.title} onClose={onClose}>
      <p className="mb-3 text-ink-soft text-sm leading-relaxed">{words.intro(bot.name)}</p>
      <ul className="flex flex-col gap-2">
        {TOPICS.map(({ id, icon: Icon }) => (
          <li key={id}>
            <button type="button" disabled={busy} onClick={() => void open(id)} className={choice}>
              <Icon aria-hidden size={18} className="mt-0.5 shrink-0 text-accent" />
              <span className="min-w-0">
                <span className="block font-medium text-sm">{words.list[id].title}</span>
                <span className="block text-muted text-xs">{words.list[id].hint}</span>
              </span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" disabled={busy} onClick={() => void open(null)} className={choice}>
            <MessageSquarePlus aria-hidden size={18} className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block font-medium text-sm">{words.blank}</span>
              <span className="block text-muted text-xs">{words.blankHint}</span>
            </span>
          </button>
        </li>
      </ul>
    </Dialog>
  );
}

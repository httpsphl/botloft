// An agent's archived conversations (spec 40.7), from its conversation
// picker: each with its name, "Export…" (40.9), "Delete…" (40.3) and
// "Restore", which brings it back to the list beside the others.

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Conversation, ConversationId } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Dialog } from "../../ui/Dialog";
import { attempt } from "../../ui/toast";
import { conversationTitle } from "../crews/SidebarConversations";
import { DeleteConversation } from "./DeleteConversation";
import { useExportConversation } from "./useExportConversation";

export function ArchivedConversations({ bot, onClose }: { bot: Bot; onClose(): void }) {
  const t = useT().conversations;
  const api = useApi();
  const [list, setList] = useState<Conversation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const exporting = useExportConversation(bot);
  const [deleting, setDeleting] = useState<{ id: ConversationId; title: string } | null>(null);
  const drop = (id: ConversationId) =>
    setList((current) => current?.filter((each) => each.id !== id) ?? null);

  useEffect(() => {
    let alive = true;
    api.call("conversations.archived", { botId: bot.id }).then(
      (found) => alive && setList(found),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [api, bot.id]);

  // Deleted from another window too.
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "conversation.deleted") {
          setList(
            (current) => current?.filter((each) => each.id !== event.params.conversationId) ?? null,
          );
        }
      }),
    [api],
  );

  const restore = (conversation: Conversation) =>
    attempt(t.restoreFailed, async () => {
      await api.call("conversations.unarchive", { conversationId: conversation.id });
      drop(conversation.id);
    });

  return (
    <Dialog title={t.archivedTitle(bot.name)} onClose={onClose}>
      {failed ? (
        <Callout tone="danger" title={t.archivedFailed} />
      ) : list === null ? (
        <LoaderCircle aria-hidden size={16} className="mx-auto my-6 animate-spin text-muted" />
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-muted text-sm">{t.archivedNone}</p>
      ) : (
        <ul aria-label={t.archivedTitle(bot.name)} className="flex flex-col gap-1">
          {list.map((conversation) => {
            const title = conversationTitle(conversation, t);
            const busy = exporting.busy(conversation.id);
            return (
              <li
                key={conversation.id}
                className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">{title}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  // Read aloud with the conversation's name: each row has one.
                  aria-label={busy ? undefined : t.exportOf(title)}
                  onClick={() => exporting.run({ id: conversation.id, title })}
                >
                  {busy ? t.exporting : t.exportOpen}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  // Not while it is being saved: the file would end where it was.
                  disabled={busy}
                  aria-label={t.deleteOf(title)}
                  onClick={() => setDeleting({ id: conversation.id, title })}
                >
                  {t.deleteOpen}
                </Button>
                <Button size="sm" onClick={() => void restore(conversation)}>
                  {t.restore}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {deleting && (
        <DeleteConversation
          bot={bot}
          conversation={deleting}
          onDeleted={() => drop(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </Dialog>
  );
}

// "Delete…" on a row of the archived conversations (spec 40.3): asks first,
// saying what goes and that it cannot be undone. A failure keeps the
// question open with what happened.

import { useT } from "../../i18n";
import type { Bot, ConversationId } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Confirm } from "../../ui/Confirm";
import { notify } from "../../ui/toast";

export function DeleteConversation({
  bot,
  conversation,
  onDeleted,
  onClose,
}: {
  bot: Bot;
  conversation: { id: ConversationId; title: string };
  onDeleted(): void;
  onClose(): void;
}) {
  const t = useT().conversations;
  const api = useApi();
  const confirm = async () => {
    await api.call("conversations.delete", { conversationId: conversation.id });
    onDeleted();
    notify(t.deleted);
  };
  return (
    <Confirm
      title={t.deleteTitle(conversation.title)}
      confirmLabel={t.delete}
      onConfirm={confirm}
      onClose={onClose}
    >
      {t.deleteBody(bot.name)}
    </Confirm>
  );
}

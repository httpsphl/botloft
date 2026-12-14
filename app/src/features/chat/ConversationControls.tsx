// The open conversation in the agent's header (spec 40.7): its name opens
// the agent's conversations, to switch, rename, archive, export (40.9) or
// bring back an archived one, with "New conversation" beside it. It works
// with the list on the left hidden too. Only Claude Code agents have more
// than their main one (40.1); the others get only "Export…".

import {
  Archive,
  ArchiveRestore,
  Download,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
} from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { mainConversationOf } from "../../lib/conversations";
import type { Bot, Conversation } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { conversationOf, openConversationOf } from "../../store/conversations";
import { Button, FitLabel } from "../../ui/Button";
import { Menu, type MenuItem } from "../../ui/Menu";
import { useStartConversation } from "../assistants/TopicDialog";
import { ArchiveConfirm, conversationTitle, RenameDialog } from "../crews/SidebarConversations";
import { ArchivedConversations } from "./ArchivedConversations";
import { useExportConversation } from "./useExportConversation";

const NONE: Conversation[] = [];

export function ConversationControls({ bot }: { bot: Bot }) {
  const t = useT().conversations;
  const openId = useApp((state) => openConversationOf(state, bot.id));
  const conversation = useApp((state) => conversationOf(state, bot.id));
  const list = useApp((state) => state.conversations[bot.id] ?? NONE);
  const openConversation = useApp((state) => state.openConversation);
  const { start: startNew, dialog: choosing } = useStartConversation(bot);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"rename" | "archive" | "archived" | null>(null);
  const exporting = useExportConversation(bot);
  // Other engines have only their main conversation (40.1).
  const onlyMain = bot.agent !== "claude";
  const shownId = onlyMain ? mainConversationOf(bot.id) : openId;
  const main = shownId === mainConversationOf(bot.id);
  const title = main ? t.main : (conversation?.title ?? t.untitled);
  const busyExport = exporting.busy(shownId);
  const exportItem: MenuItem = {
    label: busyExport ? t.exporting : t.exportOpen,
    icon: Download,
    disabled: busyExport,
    onSelect: () => exporting.run({ id: shownId, title }),
  };
  // Saving the main conversation is all those agents' menu has.
  if (onlyMain) {
    return (
      <Menu
        label={t.pick(bot.name)}
        text={<span className="hidden max-w-40 truncate @2xl:block">{t.main}</span>}
        icon={MessagesSquare}
        quiet
        items={[exportItem]}
      />
    );
  }
  const start = async () => {
    setBusy(true);
    await startNew();
    setBusy(false);
  };
  const items: MenuItem[] = [
    ...list.map((each) => ({
      id: each.id,
      label: each.id === mainConversationOf(bot.id) ? t.main : conversationTitle(each, t),
      checked: each.id === openId,
      onSelect: () => openConversation(bot.id, each.id),
    })),
    // The main conversation keeps its name and cannot be archived.
    ...(main || !conversation
      ? []
      : [
          { label: t.renameOpen, icon: Pencil, onSelect: () => setDialog("rename") },
          { label: t.archiveOpen, icon: Archive, onSelect: () => setDialog("archive") },
        ]),
    exportItem,
    { label: t.archivedOpen, icon: ArchiveRestore, onSelect: () => setDialog("archived") },
  ];
  return (
    <div className="flex min-w-0 shrink items-center gap-1">
      <Menu
        label={t.pick(bot.name)}
        // In a narrow header only the icon stays, so the agent's name keeps its room.
        text={<span className="hidden max-w-40 truncate @2xl:block">{title}</span>}
        icon={MessagesSquare}
        quiet
        items={items}
      />
      <Button
        size="sm"
        variant="ghost"
        icon={MessageSquarePlus}
        title={t.newHint(bot.name)}
        disabled={busy}
        onClick={() => void start()}
      >
        <FitLabel>{t.new}</FitLabel>
      </Button>
      {choosing}
      {dialog === "rename" && conversation && (
        <RenameDialog conversation={conversation} onClose={() => setDialog(null)} />
      )}
      {dialog === "archive" && conversation && (
        <ArchiveConfirm conversation={conversation} title={title} onClose={() => setDialog(null)} />
      )}
      {dialog === "archived" && <ArchivedConversations bot={bot} onClose={() => setDialog(null)} />}
    </div>
  );
}

import {
  Archive,
  ArrowRightLeft,
  Bell,
  BellOff,
  Crown,
  FileArchive,
  FileClock,
  FolderOpen,
  Mail,
  MailOpen,
  Pencil,
  RefreshCcw,
  RotateCw,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { doneAlerts, useWantsDone } from "../../shell/prefs";
import { isSolo, mainAssistant } from "../../store/assistants";
import { useApi, useApp, useHost } from "../../store/context";
import { isUnread } from "../../store/seen";
import { Confirm } from "../../ui/Confirm";
import type { MenuItem } from "../../ui/Menu";
import { attempt } from "../../ui/toast";
import { MoveBot } from "../assistants/MoveBot";
import { useChooseMain, useIsMain } from "../assistants/useMain";
import { LoseChief } from "../crews/LoseChief";
import { useFoldersHere } from "../files/fileActions";
import { ClaudeAiImport } from "../maker/ClaudeAiImport";
import { HistoryImport } from "../maker/HistoryImport";
import { BotDialog } from "./BotDialog";
import { isChief } from "./ChiefBadge";
import { DeleteBot } from "./DeleteBot";
import { useIsMaker } from "./useIsMaker";

type Open =
  | "edit"
  | "archive"
  | "archiveChief"
  | "stopChief"
  | "delete"
  | "fresh"
  | "code"
  | "ai"
  | "move"
  | "main"
  | null;

/**
 * What the owner can do with a bot from a menu, and the dialogs those
 * actions open (`null` while none is). The header's menu and the right-click
 * menu of the conversation list both come from here, so they stay the same.
 */
export function useBotActions(
  bot: Bot,
  crew: Crew,
): { items: MenuItem[]; dialogs: ReactNode | null } {
  const t = useT();
  const words = t.bots.header;
  const api = useApi();
  const host = useHost();
  const foldersHere = useFoldersHere();
  const putBot = useApp((state) => state.putBot);
  const putCrew = useApp((state) => state.putCrew);
  const unread = useApp((state) => isUnread(state, bot.id));
  const markRead = useApp((state) => state.markRead);
  const markUnread = useApp((state) => state.markUnread);
  const tellsDone = useWantsDone(bot.id);
  const chief = isChief(bot, crew);
  // The Maker is always there and works alone (spec 36.2): no chief, no
  // archive, no delete, so the menu does not offer them.
  const maker = useIsMaker(bot.id);
  const main = useIsMain(bot.id);
  const chooseMain = useChooseMain();
  const currentMain = useApp(mainAssistant);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const offered: (MenuItem | false)[] = [
    { label: words.edit, icon: Pencil, onSelect: () => setOpen("edit") },
    // Bringing a history to the Maker, also once its chat is no longer
    // empty (spec 36.7).
    // So does the main assistant, who builds in its place (spec 49.9).
    (maker || main) && {
      label: t.maker.history.open,
      icon: FileClock,
      onSelect: () => setOpen("code"),
    },
    (maker || main) && {
      label: t.maker.claudeAi.open,
      icon: FileArchive,
      onSelect: () => setOpen("ai"),
    },
    // Only an assistant can be the main one (spec 49.1).
    !maker &&
      isSolo(crew) && {
        label: main ? t.assistants.main.unmake : t.assistants.main.make,
        icon: main ? StarOff : Star,
        // Leaving the role, or taking it from another, ends that one's news.
        onSelect: () => (main || currentMain ? setOpen("main") : void chooseMain(bot.id)),
      },
    // Stopping asks first: the crew is left without a chief (spec 10.2).
    // An assistant has no crew to lead (spec 46.2).
    !maker &&
      !isSolo(crew) && {
        label: chief ? words.stopChief : words.makeChief,
        icon: Crown,
        onSelect: () =>
          chief
            ? setOpen("stopChief")
            : attempt(words.failed.chief, async () =>
                putCrew(await api.call("crews.setLead", { crewId: crew.id, botId: bot.id })),
              ),
      },
    {
      label: words.restart,
      icon: RotateCw,
      disabled: bot.paused || crew.paused,
      onSelect: () =>
        attempt(words.failed.restart, async () =>
          putBot(await api.call("bots.restart", { botId: bot.id, fresh: false })),
        ),
    },
    {
      label: words.restartFresh,
      icon: RefreshCcw,
      disabled: bot.paused || crew.paused,
      onSelect: () => setOpen("fresh"),
    },
    // A server's folders are not this computer's to open (spec 42.7).
    ...(foldersHere
      ? [
          {
            label: words.openFolder,
            icon: FolderOpen,
            onSelect: () => attempt(words.failed.openFolder, () => host.openPath(bot.workspace)),
          },
        ]
      : []),
    unread
      ? { label: words.markRead, icon: MailOpen, onSelect: () => markRead([bot.id]) }
      : { label: words.markUnread, icon: Mail, onSelect: () => markUnread(bot.id) },
    // Over the switch for all in Settings > Notifications (spec 15.1).
    tellsDone
      ? {
          label: words.doneOff(bot.name),
          icon: BellOff,
          onSelect: () => doneAlerts.set(bot.id, false),
        }
      : { label: words.doneOn(bot.name), icon: Bell, onSelect: () => doneAlerts.set(bot.id, true) },
    // Into another crew, or to the assistants and back (spec 46.8).
    !maker && {
      label: t.assistants.move.menu,
      icon: ArrowRightLeft,
      onSelect: () => setOpen("move"),
    },
    !maker && {
      label: words.archive,
      icon: Archive,
      danger: true,
      onSelect: () => setOpen("archive"),
    },
    !maker && {
      label: words.delete,
      icon: Trash2,
      danger: true,
      onSelect: () => setOpen("delete"),
    },
  ];
  const items = offered.filter((item): item is MenuItem => item !== false);
  const archive = () =>
    attempt(words.failed.archive, async () =>
      putBot(await api.call("bots.archive", { botId: bot.id })),
    );
  const lose = t.crews.chief.lose;
  const leave = t.assistants.main.leave;

  const dialogs =
    open === "edit" ? (
      <BotDialog bot={bot} onClose={close} />
    ) : open === "fresh" ? (
      <Confirm
        title={words.fresh.title}
        confirmLabel={words.fresh.confirm}
        onClose={close}
        onConfirm={() =>
          attempt(words.failed.restart, async () =>
            putBot(await api.call("bots.restart", { botId: bot.id, fresh: true })),
          )
        }
      >
        {words.fresh.body(bot.name)}
      </Confirm>
    ) : open === "archive" ? (
      <Confirm
        title={words.archiveConfirm.title(bot.name)}
        confirmLabel={words.archiveConfirm.confirm}
        // Once the chief's archive is confirmed, one more question follows.
        onClose={() => setOpen((now) => (now === "archive" ? null : now))}
        onConfirm={async () => (chief ? setOpen("archiveChief") : archive())}
      >
        {words.archiveConfirm.body}
        {main && <p className="mt-2">{t.assistants.main.losesNote(bot.name)}</p>}
      </Confirm>
    ) : open === "main" ? (
      <Confirm
        title={main ? leave.title(bot.name) : leave.swapTitle}
        confirmLabel={leave.confirm}
        onClose={close}
        onConfirm={() => chooseMain(main ? null : bot.id)}
      >
        {leave.body(main ? bot.name : (currentMain?.name ?? ""))}
      </Confirm>
    ) : open === "archiveChief" ? (
      <LoseChief crew={crew} confirmLabel={lose.archive} onConfirm={archive} onClose={close} />
    ) : open === "stopChief" ? (
      <LoseChief
        crew={crew}
        confirmLabel={lose.confirm}
        onClose={close}
        onConfirm={() =>
          attempt(words.failed.chief, async () =>
            putCrew(await api.call("crews.setLead", { crewId: crew.id, botId: null })),
          )
        }
      />
    ) : open === "code" ? (
      <HistoryImport onClose={close} />
    ) : open === "ai" ? (
      <ClaudeAiImport onClose={close} />
    ) : open === "delete" ? (
      <DeleteBot bot={bot} chiefOf={chief ? crew : undefined} onClose={close} />
    ) : open === "move" ? (
      <MoveBot bot={bot} crew={crew} onClose={close} />
    ) : null;

  return { items, dialogs };
}

import { Ellipsis, Pause, Play, ShieldOff } from "lucide-react";
import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Badge } from "../../ui/Badge";
import { Button, FitLabel } from "../../ui/Button";
import { Menu } from "../../ui/Menu";
import { attempt } from "../../ui/toast";
import { MainBadge } from "../assistants/MainBadge";
import { useIsMain } from "../assistants/useMain";
import { ConversationControls } from "../chat/ConversationControls";
import { stepLine } from "../crews/SidebarConversation";
import { BotAvatar, moodOf } from "./BotAvatar";
import { BotStateBadge } from "./BotStateBadge";
import { useBotActions } from "./botActions";
import { ChiefBadge, isChief } from "./ChiefBadge";
import { useMascotLook } from "./mascotLook";
import { type HeaderPanels, PanelSignalChip, PanelsMenu } from "./PanelsMenu";
import { panelSignals } from "./panelSignals";
import { useIsMaker } from "./useIsMaker";

/** The bot's name, state and actions. */
export function BotHeader({
  bot,
  crew,
  panels,
}: {
  bot: Bot;
  crew: Crew;
  /** The panels beside the chat: the one open and what the others have. */
  panels: HeaderPanels;
}) {
  const t = useT();
  const words = t.bots.header;
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const chief = isChief(bot, crew);
  const actions = useBotActions(bot, crew);
  const mood = moodOf(bot, crew.paused);
  const look = useMascotLook(bot.id, mood);
  const maker = useIsMaker(bot.id);
  // The main assistant shows bigger, with the step it is on (spec 49.1).
  const main = useIsMain(bot.id);
  const step = main ? stepLine(bot, t) : null;
  // What a panel has for the owner, said in words under the name.
  const [signal] = panelSignals(panels, panels.open);
  const chip = signal && <PanelSignalChip bot={bot} signal={signal} panels={panels} />;

  const setPaused = (paused: boolean) =>
    attempt(paused ? words.failed.pause : words.failed.resume, async () =>
      putBot(await api.call("bots.setPaused", { botId: bot.id, paused })),
    );

  return (
    // In a narrow window the handle gives way first, then the button labels:
    // the few buttons stay beside the name, which always shows.
    // The tabs under it draw the line that closes it.
    <header className="@container flex flex-wrap items-center gap-x-3 gap-y-1 px-5 pt-2.5 pb-1.5">
      <BotAvatar
        color={bot.color}
        size={main ? 40 : 32}
        mood={mood}
        doing={look.doing}
        face={look.face}
        maker={maker}
        botId={bot.id}
        starting={bot.state === "launching"}
      />
      <div className="min-w-0 flex-1 basis-32">
        <div className="flex items-baseline gap-2">
          <h1 className="truncate font-semibold text-base tracking-tight">{bot.name}</h1>
          <span
            className="min-w-0 shrink-[100] truncate font-mono text-muted text-xs"
            data-selectable
          >
            @{bot.handle}
          </span>
        </div>
        {/* Clipped at the side: in a narrow window it never runs over the
            buttons. The room at each side is for the notice's focus ring. */}
        <div className="-mx-1 flex min-w-0 items-center gap-3 overflow-x-clip px-1 text-xs">
          {/* The ask leads, so a narrow window never cuts it. */}
          {signal?.kind === "help" && chip}
          <BotStateBadge bot={bot} crewPaused={crew.paused} sleep />
          {chief && <ChiefBadge crew={crew} />}
          {main && <MainBadge fit />}
          {bot.permissionMode === "bypass_permissions" && (
            <Badge tone="danger" icon={ShieldOff} title={t.chat.mode.badgeHint}>
              {t.chat.mode.badge}
            </Badge>
          )}
          {signal?.kind !== "help" && chip}
          <span className="truncate text-muted">{step ?? (bot.role || words.noRole)}</span>
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-3">
        <ConversationControls bot={bot} />
        {bot.paused ? (
          <Button
            size="sm"
            variant="ghost"
            icon={Play}
            title={words.resume}
            onClick={() => setPaused(false)}
          >
            <FitLabel>{words.resume}</FitLabel>
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            icon={Pause}
            title={words.pause}
            onClick={() => setPaused(true)}
          >
            <FitLabel>{words.pause}</FitLabel>
          </Button>
        )}
        <PanelsMenu bot={bot} panels={panels} />
        <Menu label={words.more} icon={Ellipsis} items={actions.items} />
      </div>
      {actions.dialogs}
    </header>
  );
}

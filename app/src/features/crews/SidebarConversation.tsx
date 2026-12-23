import { memo, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { type Messages, useT } from "../../i18n";
import { when } from "../../lib/format";
import { plainText } from "../../lib/plainText";
import type { Activity, Bot, Crew } from "../../lib/protocol.gen";
import { activityOf } from "../../store/app";
import { isMain } from "../../store/assistants";
import { useApp } from "../../store/context";
import { isUnread } from "../../store/seen";
import { ContextMenu, menuPoint, type Point } from "../../ui/ContextMenu";
import { APP_OPENED } from "../../ui/motion";
import { MainBadge } from "../assistants/MainBadge";
import { BotStateBadge, stateView } from "../bots/BotStateBadge";
import { useBotActions } from "../bots/botActions";
import { ChiefBadge, isChief } from "../bots/ChiefBadge";
import { ListAvatar } from "../bots/ListAvatar";
import { noticeText } from "../chat/noticeText";
import { START_PLAN_TOOL } from "../chat/StartPlanCard";
import { progressOf, stepText } from "../chat/todos";
import { toolAction, toolTitle } from "../chat/toolNames";
import { DOCUMENT_TOOL } from "../documents/kinds";
import { SidebarConversations } from "./SidebarConversations";
import { row } from "./SidebarPages";

/** Memoized: a change to one bot re-renders only its own line. */
export const Conversation = memo(function Conversation({ bot, crew }: { bot: Bot; crew: Crew }) {
  const t = useT();
  const selected = useApp((state) => state.selectedBotId === bot.id);
  const selectBot = useApp((state) => state.selectBot);
  // A right-click opens the bot's menu, the same as in its header.
  const actions = useBotActions(bot, crew);
  const [menuAt, setMenuAt] = useState<Point | null>(null);
  const closeMenu = useCallback(() => setMenuAt(null), []);
  const activity = useApp((state) => activityOf(state, bot.id));
  const unread = useApp((state) => isUnread(state, bot.id));
  const main = useApp((state) => isMain(state, bot));
  return (
    <li className={bot.createdAt > APP_OPENED ? "animate-rise" : undefined}>
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        aria-label={[bot.name, stateView(bot, crew.paused).label, unread && t.crews.sidebar.unread]
          .filter(Boolean)
          .join(", ")}
        onClick={() => selectBot(bot.id)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuAt(menuPoint(event));
        }}
        className={`${row} gap-3 px-2.5 py-2 ${selected || menuAt ? "bg-sunken" : ""}`}
      >
        <ListAvatar bot={bot} crewPaused={crew.paused} size={42} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <span className={`truncate text-base ${unread ? "font-semibold" : "font-medium"}`}>
                {bot.name}
              </span>
              {isChief(bot, crew) && <ChiefBadge crew={crew} compact />}
              {main && <MainBadge compact />}
            </span>
            {activity && (
              <time
                className="shrink-0 text-muted text-xs"
                dateTime={new Date(activity.at).toISOString()}
              >
                {when(activity.at)}
              </time>
            )}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
            <BotStateBadge bot={bot} crewPaused={crew.paused} compact />
            <span className={`min-w-0 flex-1 truncate ${unread ? "text-ink" : "text-muted"}`}>
              {stepLine(bot, t) ??
                (activity ? activityText(activity, t) : bot.role || t.crews.sidebar.noMessages)}
            </span>
            {/* One strong signal per row: an agent that needs the owner already
                says so in its badge, so it gets no unread dot beside it. */}
            {unread && !needsOwner(bot) && (
              <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-accent" />
            )}
          </span>
        </span>
      </button>
      <SidebarConversations bot={bot} />
      {menuAt && (
        <ContextMenu
          label={t.bots.header.menuOf(bot.name)}
          items={actions.items}
          at={menuAt}
          onClose={closeMenu}
        />
      )}
      {/* Outside the list: a dialog is not part of the navigation. */}
      {actions.dialogs && createPortal(actions.dialogs, document.body)}
    </li>
  );
});

/**
 * What an agent at work is on, from its list of steps (spec 45.4): how many
 * are done and the step under way, "2/7 · Running the tests". `null` when it
 * is not working or no step is under way.
 */
export function stepLine(bot: Bot, t: Messages): string | null {
  if (bot.state !== "busy") {
    return null;
  }
  const { done, total, current } = progressOf(bot.todos);
  return current ? t.todos.line(done, total, stepText(current)) : null;
}

/**
 * The conversation-list line, worded here in the owner's language from what
 * the daemon sends (it sends no wording). What someone wrote shows as plain
 * words: the chat renders its Markdown, a line would show the marks raw. A
 * command or a path keeps its own characters.
 */
export function activityText(activity: Activity, t: Messages): string {
  const { text, tool, status } = activity;
  switch (activity.kind) {
    case "owner":
      return t.crews.sidebar.fromOwner(plainText(text));
    case "approval": {
      // A plan before long work starts by itself: nothing waits for the owner.
      if (tool === START_PLAN_TOOL) {
        return t.crews.sidebar.showedPlan(plainText(text));
      }
      const action = tool ? toolAction(tool, t.tools) : text;
      // Answered, it says how, in the words its card ends with in the chat.
      return status && status !== "pending"
        ? t.chat.approval[status](action)
        : t.crews.sidebar.awaitingApproval(action);
    }
    case "notice":
      return noticeText(activity, t.chat.notice);
    case "question":
      return t.questions.activity(plainText(text));
    case "note":
      return t.questions.noteActivity(plainText(text));
    case "card":
      // A document says so on its line (spec 48.4).
      return tool === DOCUMENT_TOOL ? t.documents.activity(text) : t.agentCards.activity(text);
    case "tool": {
      if (!tool) {
        return text;
      }
      const title = toolTitle(tool, t.tools);
      return text ? `${title} · ${text}` : title;
    }
    default:
      return plainText(text);
  }
}

/** Waiting for the owner's answer or sign-in: its badge already calls them. */
function needsOwner(bot: Bot): boolean {
  return bot.state === "needs_approval" || bot.state === "auth_error";
}

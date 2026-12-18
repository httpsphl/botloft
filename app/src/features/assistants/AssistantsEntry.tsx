// The assistants as a section of the list, above the crews (spec 46.5):
// their row opens their page, folds like a crew's and adds a new one.

import { ChevronDown, Plus, UserRound } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import type { AppState } from "../../store/app";
import { assistantList, isMain, mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { isUnread } from "../../store/seen";
import { CountBadge } from "../../ui/Badge";
import { BotDialog } from "../bots/BotDialog";
import { Conversation } from "../crews/SidebarConversation";
import { row } from "../crews/SidebarPages";
import { matchesFilter, useStateFilter } from "../crews/stateFilter";

/** The assistants' mark: a person in a rounded square, the size of a crew's. */
export function AssistantsMark({ size }: { size: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center bg-sunken text-ink-soft ring-1 ring-line"
      style={{ width: size, height: size, borderRadius: Math.max(3, Math.round(size * 0.24)) }}
    >
      <UserRound size={Math.round(size * 0.6)} strokeWidth={2} />
    </span>
  );
}

export function AssistantsEntry() {
  const t = useT();
  const words = t.assistants;
  const filter = useStateFilter();
  const bots = useApp(
    useShallow((state) =>
      listed(state).filter((bot) => matchesFilter(filter, bot, isUnread(state, bot.id))),
    ),
  );
  const unread = useApp((state) => listed(state).filter((bot) => isUnread(state, bot.id)).length);
  const selected = useApp((state) => state.page === "assistants");
  const openPage = useApp((state) => state.openPage);
  const openBotId = useApp((state) => state.selectedBotId);
  // The main one comes first and stays in view, folded or filtered (spec 49.1).
  const main = useApp(mainAssistant);
  // Folded like a crew; kept by the app, since the daemon keeps crews' folds.
  const collapsed = usePref(prefs.assistantsFolded);
  const [creating, setCreating] = useState(false);
  // Folded, the open conversation still shows, and a dot tells one waits.
  const others = collapsed ? bots.filter((bot) => bot.id === openBotId) : bots;
  const shown = main ? [main, ...others] : others;
  const waiting =
    collapsed && bots.some((bot) => bot.state === "needs_approval" || bot.state === "auth_error");

  // Filtering, the section with nothing to show steps aside.
  if (filter !== "all" && bots.length === 0 && !main) {
    return null;
  }
  return (
    <li className={`mt-2 ${shown.length > 0 ? "pb-2" : ""}`}>
      <div className="relative flex items-center">
        <button
          type="button"
          aria-current={selected ? "page" : undefined}
          title={words.section.open}
          onClick={() => openPage("assistants")}
          className={`${row} h-10 gap-4.75 pr-16 pl-4.25 font-semibold text-sm ${selected ? "bg-sunken" : ""}`}
        >
          <AssistantsMark size={28} />
          <span className="min-w-0 flex-1 truncate">{words.title}</span>
          {waiting && (
            <span className="flex shrink-0">
              <span aria-hidden className="live-dot" style={{ background: "var(--warn)" }} />
              <span className="sr-only">{words.section.waiting}</span>
            </span>
          )}
          {unread > 0 && (
            <CountBadge tone="quiet" count={unread} label={t.crews.sidebar.unreadCount(unread)} />
          )}
        </button>
        <button
          type="button"
          aria-label={words.new}
          title={words.new}
          onClick={() => setCreating(true)}
          className="absolute right-8 z-10 grid size-7 place-items-center rounded-lg text-quiet hover:bg-hover hover:text-ink"
        >
          <Plus aria-hidden size={14} />
        </button>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={collapsed ? words.section.expand : words.section.collapse}
          title={collapsed ? words.section.expand : words.section.collapse}
          onClick={() => prefs.assistantsFolded.set(!collapsed)}
          className="absolute right-1 z-10 grid size-7 place-items-center rounded-lg text-quiet hover:bg-hover hover:text-ink"
        >
          <ChevronDown
            aria-hidden
            size={14}
            className={`transition-transform duration-150 ${collapsed ? "-rotate-90" : ""}`}
          />
        </button>
      </div>
      <ul className={shown.length > 0 ? "mt-1" : undefined}>
        {shown.map((bot) => (
          <AssistantRow key={bot.id} bot={bot} />
        ))}
      </ul>
      {/* Outside the list: a dialog is not part of the navigation. */}
      {creating &&
        createPortal(<BotDialog crewId={null} onClose={() => setCreating(false)} />, document.body)}
    </li>
  );
}

/** The assistants after the main one, who has the section's first line (spec 49.1). */
function listed(state: AppState): Bot[] {
  return assistantList(state).filter((bot) => !isMain(state, bot));
}

function AssistantRow({ bot }: { bot: Bot }) {
  const crew = useApp((state) => state.crews[bot.crewId]);
  return crew ? <Conversation bot={bot} crew={crew} /> : null;
}

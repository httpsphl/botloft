// The main assistant on the home (spec 49.1): its toy, big, with what it is
// doing, one click from its chat. With none chosen, an invitation to pick
// one, which the owner can put away.

import { Plus, X } from "lucide-react";
import { useId, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import { activityOf } from "../../store/app";
import { assistantList, mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { BotStateBadge } from "../bots/BotStateBadge";
import { ListAvatar } from "../bots/ListAvatar";
import { activityText, stepLine } from "../crews/SidebarConversation";
import { useUnreadCount } from "../news/selectors";
import { MainBadge } from "./MainBadge";
import { useChooseMain, useCreateMain } from "./useMain";

/** The most assistants the invitation offers by name. */
const OFFERED = 4;

export function MainHome() {
  const main = useApp(mainAssistant);
  const hidden = usePref(prefs.mainInviteHidden);
  if (main) {
    return <MainCard bot={main} />;
  }
  return hidden ? null : <MainInvite onLater={() => prefs.mainInviteHidden.set(true)} />;
}

function MainCard({ bot }: { bot: Bot }) {
  const t = useT();
  const words = t.assistants.main;
  const selectBot = useApp((state) => state.selectBot);
  const activity = useApp((state) => activityOf(state, bot.id));
  const unread = useUnreadCount(bot.id);
  const attention = useApp(
    (state) =>
      Object.values(state.trackers).filter(
        (tracker) => tracker.botId === bot.id && tracker.attention && tracker.state !== "done",
      ).length,
  );
  const waiting = [
    unread > 0 ? words.news(unread) : null,
    attention > 0 ? words.attention(attention) : null,
  ].filter(Boolean);
  const line = stepLine(bot, t) ?? (activity ? activityText(activity, t) : words.idle);
  // The button's name is fixed: what waits is read after it.
  const waitingId = useId();
  return (
    <section aria-label={words.home}>
      <button
        type="button"
        aria-label={words.open(bot.name)}
        aria-describedby={waiting.length > 0 ? waitingId : undefined}
        onClick={() => selectBot(bot.id)}
        className="flex w-full items-center gap-4 rounded-2xl bg-bubble p-4 text-left card-lift hover:bg-sunken"
      >
        <ListAvatar bot={bot} crewPaused={false} size={64} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-lg tracking-tight">{bot.name}</span>
            <MainBadge compact />
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm">
            <BotStateBadge bot={bot} sleep />
            <span className="min-w-0 flex-1 truncate text-muted">{line}</span>
          </span>
          {waiting.length > 0 && (
            <span id={waitingId} className="mt-0.5 block text-ink-soft text-sm">
              {waiting.join(" · ")}
            </span>
          )}
        </span>
      </button>
    </section>
  );
}

/**
 * Picks the main assistant among the ones there are, or makes a new one
 * in one click: its chat opens on its welcome, where the owner names it
 * (spec 49.2). `onLater` puts the invitation away.
 */
export function MainInvite({
  onLater,
  title,
  body,
}: {
  onLater?: () => void;
  /** Another heading and text for places that are not Home (the welcome screen). */
  title?: string;
  body?: string;
}) {
  const words = useT().assistants.main;
  const bots = useApp(useShallow(assistantList));
  const choose = useChooseMain();
  const makeMain = useCreateMain();
  // A second click while the first is still making the assistant would make another.
  const making = useRef(false);
  const create = async () => {
    if (making.current) {
      return;
    }
    making.current = true;
    try {
      await makeMain();
    } finally {
      making.current = false;
    }
  };
  return (
    <section
      aria-label={title ?? words.invite.title}
      className="relative rounded-2xl bg-bubble p-4"
    >
      <h2 className="pr-8 font-semibold text-base">{title ?? words.invite.title}</h2>
      <p className="mt-0.5 text-muted text-sm">{body ?? words.invite.body}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {bots.slice(0, OFFERED).map((bot) => (
          <Button
            key={bot.id}
            title={words.invite.pick(bot.name)}
            aria-label={words.invite.pick(bot.name)}
            onClick={() => choose(bot.id)}
          >
            <ListAvatar bot={bot} crewPaused={false} size={20} />
            {bot.name}
          </Button>
        ))}
        <Button variant={bots.length === 0 ? "primary" : "ghost"} icon={Plus} onClick={create}>
          {words.invite.create}
        </Button>
      </div>
      {onLater && (
        <span className="absolute top-2 right-2">
          <Button variant="ghost" size="sm" icon={X} label={words.invite.later} onClick={onLater} />
        </span>
      )}
    </section>
  );
}

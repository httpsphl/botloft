// A crew as a card on the home (spec 15.1): its faces, what they do, its
// unread count; a click opens the crew.

import { Pause, UsersRound } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApp } from "../../store/context";
import { unreadIn } from "../../store/seen";
import { CountBadge } from "../../ui/Badge";
import { BotAvatar, moodOf } from "../bots/BotAvatar";
import { CrewMark } from "./CrewMark";

/** Faces shown on a card, as many as fit its block; the rest are counted. */
const FACES = 4;

/** A crew as a card: its faces, what they do, its unread count; also on the home. */
export function CrewCard({ crew }: { crew: Crew }) {
  const t = useT();
  const words = t.crews.overview;
  const bots = useApp(useShallow((state) => botsOf(state, crew.id)));
  const unread = useApp((state) => unreadIn(state, crew.id));
  const selectCrew = useApp((state) => state.selectCrew);
  const { working, waiting } = tally(bots);
  const parts = [
    waiting > 0 && words.waiting(waiting),
    working > 0 && words.working(working),
  ].filter((part): part is string => Boolean(part));
  const status = crew.paused
    ? t.crews.paused
    : parts.join(" · ") || (bots.length > 0 ? words.calm : words.noBots);
  return (
    <li>
      <button
        type="button"
        onClick={() => selectCrew(crew.id)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-bubble text-left card-lift"
      >
        <span
          aria-hidden
          className="flex h-24 w-full shrink-0 items-center justify-center gap-2 bg-plate transition-colors group-hover:bg-hover"
        >
          {bots.slice(0, FACES).map((bot) => (
            // Still: a page of crews would otherwise repaint every toy. The
            // agent gives each its own shape and wear (spec 44.8).
            <BotAvatar
              key={bot.id}
              botId={bot.id}
              color={bot.color}
              size={40}
              mood={moodOf(bot, crew.paused)}
              still
            />
          ))}
          {bots.length > FACES && (
            <span className="text-muted text-xs tabular-nums">+{bots.length - FACES}</span>
          )}
          {bots.length === 0 && <UsersRound size={24} className="text-muted" />}
        </span>
        <span className="flex w-full min-w-0 flex-1 flex-col gap-3 p-4">
          <span className="flex w-full items-center gap-2.5">
            <CrewMark crew={crew} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{crew.name}</span>
              <span className="block text-muted text-xs">{t.crews.view.bots(bots.length)}</span>
            </span>
            {unread > 0 && (
              <CountBadge tone="quiet" count={unread} label={t.crews.sidebar.unreadCount(unread)} />
            )}
          </span>
          <span
            className={`flex items-center gap-1.5 text-xs ${waiting > 0 && !crew.paused ? "font-medium text-warn" : "text-muted"}`}
          >
            {crew.paused && <Pause aria-hidden size={12} />}
            {status}
          </span>
        </span>
      </button>
    </li>
  );
}

function tally(bots: Bot[]): { working: number; waiting: number } {
  let working = 0;
  let waiting = 0;
  for (const bot of bots) {
    if (bot.state === "busy" || bot.state === "launching") {
      working += 1;
    } else if (bot.state === "needs_approval" || bot.state === "auth_error") {
      waiting += 1;
    }
  }
  return { working, waiting };
}

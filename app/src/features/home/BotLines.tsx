// "Working now" and "New replies" on the home (spec 15.1): one line per
// agent of any crew, with what it does or did last, as its line in the
// conversation list says it; a click opens its chat.

import { Check } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { fromNow, when } from "../../lib/format";
import type { Bot } from "../../lib/protocol.gen";
import { activityOf } from "../../store/app";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { isUnread } from "../../store/seen";
import { Button } from "../../ui/Button";
import { BotAvatar, moodOf } from "../bots/BotAvatar";
import { activityText, stepLine } from "../crews/SidebarConversation";

const working = (bot: Bot) => bot.state === "busy" || bot.state === "launching";

/** Busy agents of every crew. */
export function useWorking(): Bot[] {
  return useApp(useShallow((state) => Object.values(state.bots).filter(working)));
}

/** Agents with a reply the owner has not read, the newest reply first. */
export function useUnread(): Bot[] {
  return useApp(
    useShallow((state) =>
      Object.values(state.bots)
        .filter((bot) => isUnread(state, bot.id))
        .sort((a, b) => (state.replyAt[b.id] ?? 0) - (state.replyAt[a.id] ?? 0)),
    ),
  );
}

export function BotLines({ bots, time }: { bots: Bot[]; time: "since" | "reply" }) {
  return (
    // One soft gray block, like the chat's balloons; each line darkens under the mouse.
    <ul className="flex flex-col gap-0.5 rounded-2xl bg-bubble p-1.5">
      {bots.map((bot) => (
        <Line key={bot.id} bot={bot} time={time} />
      ))}
    </ul>
  );
}

function Line({ bot, time }: { bot: Bot; time: "since" | "reply" }) {
  const t = useT();
  const crew = useApp((state) => state.crews[bot.crewId]);
  const activity = useApp((state) => activityOf(state, bot.id));
  const replyAt = useApp((state) => state.replyAt[bot.id]);
  const selectBot = useApp((state) => state.selectBot);
  const markRead = useApp((state) => state.markRead);
  const at = time === "reply" ? replyAt : activity?.at;
  return (
    <li className="group/line relative">
      <button
        type="button"
        onClick={() => selectBot(bot.id)}
        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-sunken"
      >
        <BotAvatar
          color={bot.color}
          botId={bot.id}
          size={40}
          mood={moodOf(bot, crew?.paused)}
          still
        />
        <span className="shrink-0 font-semibold">{bot.name}</span>
        {crew && (
          <span className="shrink-0 text-muted text-xs">
            {isSolo(crew) ? t.assistants.place : t.questions.entry.inCrew(crew.name)}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-ink-soft">
          {stepLine(bot, t) ?? (activity ? activityText(activity, t) : bot.role)}
        </span>
        {at !== undefined && (
          <time
            className={`shrink-0 text-muted text-xs ${time === "reply" ? "group-focus-within/line:opacity-0 group-hover/line:opacity-0" : ""}`}
            dateTime={new Date(at).toISOString()}
          >
            {time === "reply" ? when(at) : fromNow(at)}
          </time>
        )}
      </button>
      {time === "reply" && (
        // In the time's place, for a reply the owner does not need to open.
        <Button
          variant="ghost"
          size="sm"
          icon={Check}
          label={t.home.markRead(bot.name)}
          onClick={() => markRead([bot.id])}
          className="-translate-y-1/2 absolute top-1/2 right-2 opacity-0 focus-visible:opacity-100 group-focus-within/line:opacity-100 group-hover/line:opacity-100"
        />
      )}
    </li>
  );
}
